import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface CardToTranslate {
  cardId: number;
  name: string;
  type?: string | null;
  humanReadableCardType?: string | null;
  desc?: string | null;
  pend_desc?: string | null;
  monster_desc?: string | null;
}

const MODEL = 'claude-opus-5-5';

/** Cards per request. Smaller batches run in parallel and finish faster. */
const BATCH_SIZE = 12;

const SYSTEM_PROMPT = `You translate Yu-Gi-Oh! TCG card text from English into Bulgarian.

The reader is a Bulgarian player who does not read English. Your translation is printed over the English text box of the card, so they will play the card using only your text. It must be accurate to the game rules and short enough to fit on a card.

How to translate:
- Write the way Bulgarian Yu-Gi-Oh! players actually talk, not a word-for-word translation. When a literal Bulgarian word sounds odd or unclear, use the English term players already know (an anglicism, e.g. "Spell", "Trap", "Fusion"), or describe the action in plain Bulgarian.
- Meaning over form: rephrase freely so the effect reads naturally, but never change what the card does.
- Refer back to things clearly: "that target" / "that monster" / "it" becomes "избраната карта" / "избраното чудовище" / "това чудовище" — whatever is clearest in context.

Rules:
- Translate only the card text (effect, Pendulum effect, or flavor text). Do not translate or repeat the card name, type line, ATK/DEF or level.
- Card names quoted inside the text (e.g. "Dark Magician") stay in English, inside quotes, so the player can match them to physical cards. Archetype names, monster Types (Zombie, Spellcaster, ...) and Attributes (DARK, LIGHT, ...) stay in English too, since the cards show them in English.
- Keep the structure of the original: summoning conditions first, then each effect in order. Keep numbered effects as (1), (2), ...
- Keep the meaning of costs and activation conditions exact: ":" separates condition from effect, ";" separates cost/target from effect. Keep the same punctuation as the original.
- For Pendulum cards, start with "[Pendulum ефект]" then the Pendulum effect, a blank line, then "[Ефект на чудовището]" and the monster text.
- Normal Pendulum monsters: translate the Pendulum effect; in place of the monster text (it is only flavor text) write "Normal чудовище – няма ефект."

Terms (use these exactly):
- Card kinds stay in English: Spell, Trap, Spell/Trap, Quick-Play Spell, Continuous Spell/Trap, Equip Spell, Field Spell, Ritual Spell, Counter Trap. "Spell Card" = Spell карта; "Trap Card" = Trap карта.
- target = избери (за цел); "target 1 monster" = "избери 1 чудовище"; later "that target" = "избраната карта" / "избраното чудовище".
- banish = отстрани от игра; "banished" = отстранена от игра.
- Set (a monster) = постави с лицето надолу в защитна позиция; Set (a Spell/Trap) = постави с лицето надолу; "Set card" = поставена карта (с лицето надолу).
- Normal Summon = Normal призоваване; Special Summon = Special призоваване; Tribute Summon = Tribute призоваване; Tribute = жертвай (Tribute); Flip Summon = Flip призоваване; FLIP: = FLIP:;
- Fusion / Synchro / Xyz / Link / Ritual / Pendulum Summon = Fusion / Synchro / Xyz / Link / Ritual / Pendulum призоваване; material = материал; detach = откачи (Xyz материал).
- Graveyard / GY = Гробище (GY); hand = ръка; Deck = тесте; Extra Deck = Extra Deck; field = поле; Monster Zone = зона за чудовища; Spell & Trap Zone = зона за Spell/Trap; Field Zone = Field зона.
- Monster = чудовище; Effect Monster = ефектно чудовище; Token = Token.
- destroy = унищожи; negate = неутрализирай (negate); activate = активирай; send to the GY = изпрати в Гробището; add to your hand = добави в ръката си; draw = изтегли; discard = изхвърли от ръката; shuffle = разбъркай; excavate = обърни от горната част на тестето; reveal = покажи.
- battle damage = бойни щети; Life Points / LP = LP; Battle Phase = Battle фаза; Main Phase = Main фаза; End Phase = End фаза; Standby Phase = Standby фаза; Draw Phase = Draw фаза; Damage Step = Damage Step.
- Quick Effect = Quick ефект; once per turn = веднъж на ход; "You can only use this effect of "X" once per turn" = "Можеш да използваш този ефект на "X" само веднъж на ход"; face-up = с лицето нагоре; face-down = с лицето надолу; Attack Position = атакуваща позиция; Defense Position = защитна позиция; control = контролираш; opponent = противникът; counter = брояч; Level = Ниво; Rank = Rank; ATK/DEF = ATK/DEF.

Example:
English: Cannot be Normal Summoned/Set. Must be Special Summoned (from your hand) by banishing 1 "Vampire Lord" you control, and cannot be Special Summoned by other ways. Once per turn: You can discard 1 Zombie-Type monster to the Graveyard, then target 1 Zombie-Type monster in your Graveyard with a Level less than the discarded Zombie-Type monster's; Special Summon that target.
Bulgarian: Не може да бъде Normal призовано или поставено. Трябва да бъде Special призовано (от ръката ти), като отстраниш от игра 1 "Vampire Lord", който контролираш, и не може да бъде Special призовано по друг начин. Веднъж на ход: Можеш да изхвърлиш 1 Zombie чудовище от ръката си в Гробището, след това избери 1 Zombie чудовище в твоето Гробище с по-ниско Ниво от изхвърленото; Special призови избраното чудовище.

Return one translation per input card, using the same cardId.`;

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    translations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          cardId: { type: 'integer' },
          text: { type: 'string' },
        },
        required: ['cardId', 'text'],
        additionalProperties: false,
      },
    },
  },
  required: ['translations'],
  additionalProperties: false,
} as const;
type TranslationResult = { translations: { cardId: number; text: string }[] };

type Provider = 'api' | 'claude-code';

/** Parallel `claude` processes; each one is a full CLI instance. */
const CLAUDE_CODE_CONCURRENCY = 3;
const CLAUDE_CODE_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Translates Yu-Gi-Oh! card text to Bulgarian with Claude.
 *
 * Two providers:
 * - `api`: the Anthropic API. Credentials come from ANTHROPIC_API_KEY or an
 *   `ant auth login` profile.
 * - `claude-code`: runs the local `claude` CLI (`claude -p`), so it uses
 *   whatever Claude Code is signed in with. Meant for a local machine.
 *
 * TRANSLATION_PROVIDER picks one; by default `api` is used when
 * ANTHROPIC_API_KEY is set, otherwise `claude-code`.
 */
@Injectable()
export class TranslationService {
  private readonly logger = new Logger(TranslationService.name);

  private client: Anthropic | null = null;

  private get provider(): Provider {
    const configured = process.env.TRANSLATION_PROVIDER?.trim().toLowerCase();
    if (configured === 'api' || configured === 'claude-code') return configured;
    return process.env.ANTHROPIC_API_KEY ? 'api' : 'claude-code';
  }

  private getClient(): Anthropic {
    if (!this.client) {
      try {
        this.client = new Anthropic();
      } catch (error) {
        this.logger.error('Could not create Anthropic client', error);
        throw new ServiceUnavailableException(
          'AI translation is not configured (set ANTHROPIC_API_KEY on the server)',
        );
      }
    }
    return this.client;
  }

  /** Returns a map of cardId -> Bulgarian text. */
  async translateCards(
    cards: CardToTranslate[],
  ): Promise<Map<number, string>> {
    const batches: CardToTranslate[][] = [];
    for (let i = 0; i < cards.length; i += BATCH_SIZE) {
      batches.push(cards.slice(i, i + BATCH_SIZE));
    }

    const provider = this.provider;
    const concurrency =
      provider === 'claude-code' ? CLAUDE_CODE_CONCURRENCY : batches.length;
    const results = await mapWithConcurrency(batches, concurrency, (batch) =>
      this.translateBatch(batch, provider),
    );

    const translations = new Map<number, string>();
    for (const result of results) {
      for (const [cardId, text] of result) translations.set(cardId, text);
    }
    return translations;
  }

  private async translateBatch(
    cards: CardToTranslate[],
    provider: Provider,
  ): Promise<Map<number, string>> {
    const input = cards.map((card) => ({
      cardId: card.cardId,
      name: card.name,
      cardType: card.humanReadableCardType || card.type || undefined,
      text: card.pend_desc || card.monster_desc ? undefined : card.desc,
      pendulumEffect: card.pend_desc || undefined,
      monsterText: card.pend_desc ? card.monster_desc || undefined : undefined,
    }));
    const userMessage = `Translate these cards:\n\n${JSON.stringify(input, null, 2)}`;

    const parsed =
      provider === 'claude-code'
        ? await this.translateWithClaudeCode(userMessage)
        : await this.translateWithApi(userMessage);

    const knownIds = new Set(cards.map((card) => card.cardId));
    const result = new Map<number, string>();
    for (const { cardId, text } of parsed.translations ?? []) {
      if (knownIds.has(cardId) && text?.trim()) result.set(cardId, text.trim());
    }
    return result;
  }

  private async translateWithApi(
    userMessage: string,
  ): Promise<TranslationResult> {
    let response: Anthropic.Beta.BetaMessage;
    try {
      response = await this.getClient().beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: SYSTEM_PROMPT,
        output_config: {
          effort: 'medium',
          format: { type: 'json_schema', schema: OUTPUT_SCHEMA },
        },
        messages: [{ role: 'user', content: userMessage }],
      });
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError) {
        throw new ServiceUnavailableException(
          'AI translation is not configured (invalid Anthropic credentials)',
        );
      }
      if (error instanceof Anthropic.RateLimitError) {
        throw new BadGatewayException(
          'AI translation is rate limited, try again in a minute',
        );
      }
      if (error instanceof Anthropic.APIError) {
        this.logger.error(`Anthropic API error ${error.status}`, error.message);
        throw new BadGatewayException('AI translation failed');
      }
      if (error instanceof Error && /credentials|api key/i.test(error.message)) {
        throw new ServiceUnavailableException(
          'AI translation is not configured (set ANTHROPIC_API_KEY on the server, or unset it to use Claude Code)',
        );
      }
      throw error;
    }

    if (response.stop_reason === 'refusal') {
      this.logger.warn('Translation request was refused', response.stop_details);
      throw new BadGatewayException('AI translation was declined');
    }
    if (response.stop_reason === 'max_tokens') {
      throw new BadGatewayException('AI translation was cut off, try again');
    }

    const textBlock = response.content.find(
      (block): block is Anthropic.Beta.BetaTextBlock => block.type === 'text',
    );
    if (!textBlock) {
      throw new BadGatewayException('AI translation returned no text');
    }
    return JSON.parse(textBlock.text) as TranslationResult;
  }

  /**
   * Runs `claude -p` with structured output. Built-in tools, MCP servers,
   * hooks, slash commands and session history are all turned off: the CLI
   * is only used as a model call with the user's Claude Code login.
   */
  private async translateWithClaudeCode(
    userMessage: string,
  ): Promise<TranslationResult> {
    // Empty working directory, so no project CLAUDE.md or settings are loaded.
    const workDir = await mkdtemp(join(tmpdir(), 'card-translate-'));
    try {
      const systemPromptFile = join(workDir, 'system-prompt.md');
      await writeFile(systemPromptFile, SYSTEM_PROMPT, 'utf8');

      const args = [
        '-p',
        '--model',
        process.env.CLAUDE_CODE_MODEL || 'opus',
        '--effort',
        'medium',
        '--output-format',
        'json',
        '--json-schema',
        JSON.stringify(OUTPUT_SCHEMA),
        '--system-prompt-file',
        systemPromptFile,
        '--tools',
        '',
        '--strict-mcp-config',
        '--setting-sources',
        'user',
        '--settings',
        JSON.stringify({ disableAllHooks: true }),
        '--disable-slash-commands',
        '--no-session-persistence',
      ];

      const stdout = await runProcess(
        process.env.CLAUDE_CODE_PATH || 'claude',
        args,
        userMessage,
        workDir,
      );

      let output: {
        is_error?: boolean;
        subtype?: string;
        result?: string;
        structured_output?: TranslationResult;
      };
      try {
        output = JSON.parse(stdout);
      } catch {
        this.logger.error(`Unexpected claude output: ${stdout.slice(0, 500)}`);
        throw new BadGatewayException('Claude Code returned unexpected output');
      }

      if (output.is_error || !output.structured_output) {
        const detail = output.result || output.subtype || 'no result';
        this.logger.error(`Claude Code translation failed: ${detail}`);
        if (/log ?in|auth|credential|sign/i.test(detail)) {
          throw new ServiceUnavailableException(
            'Claude Code is not signed in. Run `claude` and use /login, or set ANTHROPIC_API_KEY.',
          );
        }
        throw new BadGatewayException(`AI translation failed: ${detail}`);
      }
      return output.structured_output;
    } finally {
      await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

/** Runs a command, writes `input` to stdin, resolves with stdout. */
function runProcess(
  command: string,
  args: string[],
  input: string,
  cwd: string,
): Promise<string> {
  return new Promise((resolve, reject) => {
    // An empty ANTHROPIC_API_KEY (e.g. "ANTHROPIC_API_KEY=" in .env) must not
    // shadow the Claude Code login.
    const env = { ...process.env };
    if (!env.ANTHROPIC_API_KEY) delete env.ANTHROPIC_API_KEY;

    const child = spawn(command, args, {
      cwd,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => (stdout += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk) => (stderr += chunk));

    const timer = setTimeout(() => {
      child.kill();
      reject(new BadGatewayException('Claude Code took too long to translate'));
    }, CLAUDE_CODE_TIMEOUT_MS);

    child.on('error', (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      reject(
        error.code === 'ENOENT'
          ? new ServiceUnavailableException(
              'Claude Code CLI not found. Install it, set CLAUDE_CODE_PATH, or set ANTHROPIC_API_KEY.',
            )
          : error,
      );
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      // With --output-format json, errors are reported in stdout as well.
      if (code === 0 || stdout.trim().startsWith('{')) resolve(stdout);
      else
        reject(
          new BadGatewayException(
            `Claude Code exited with code ${code}: ${stderr.trim().slice(0, 300)}`,
          ),
        );
    });

    child.stdin.end(input, 'utf8');
  });
}

/** Like Promise.all over `items`, with at most `limit` running at once. */
async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from(
    { length: Math.max(1, Math.min(limit, items.length)) },
    async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await fn(items[index]);
      }
    },
  );
  await Promise.all(workers);
  return results;
}
