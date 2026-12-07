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
import type { IDeckInsight } from '@card-collection-manager-app/shared';
import { CARD_TERMS } from './card-terms';
import {
  buildDeckInsightMessage,
  DECK_INSIGHT_SCHEMA,
  DECK_INSIGHT_SYSTEM_PROMPT,
  type CardForInsight,
} from './deck-insight.prompt';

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
${CARD_TERMS}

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

/** One structured-output request to Claude. */
interface AiTask {
  /** Used in error messages, e.g. "translation". */
  label: string;
  system: string;
  userMessage: string;
  schema: Record<string, unknown>;
  effort: 'medium' | 'high';
  maxTokens: number;
}

/** Parallel `claude` processes; each one is a full CLI instance. */
const CLAUDE_CODE_CONCURRENCY = 3;
const CLAUDE_CODE_TIMEOUT_MS = 8 * 60 * 1000;

/**
 * Calls Claude for the deck features: card translation and deck analysis,
 * both in Bulgarian.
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
          'AI is not configured (set ANTHROPIC_API_KEY on the server)',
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

  /**
   * Analyzes a whole deck: strategy, combos, card interactions, weaknesses
   * and tips, in Bulgarian.
   */
  async analyzeDeck(
    deckName: string,
    cards: CardForInsight[],
    instructions: string | null = null,
  ): Promise<IDeckInsight> {
    const insight = await this.run<IDeckInsight>(
      {
        label: 'deck analysis',
        system: DECK_INSIGHT_SYSTEM_PROMPT,
        userMessage: buildDeckInsightMessage(deckName, cards, instructions),
        schema: DECK_INSIGHT_SCHEMA,
        effort: 'high',
        maxTokens: 32000,
      },
      this.provider,
    );

    // Card references must match deck cards, so the page can show them.
    const byName = new Map(
      cards.map((card) => [card.name.toLowerCase(), card.name] as const),
    );
    const known = (names: string[]) =>
      names
        .map((name) => byName.get(name.replace(/^"|"$/g, '').toLowerCase()))
        .filter((name): name is string => !!name);

    return {
      ...insight,
      keyCards: insight.keyCards.filter((card) =>
        byName.has(card.name.toLowerCase()),
      ),
      combos: insight.combos.map((combo) => ({
        ...combo,
        cards: known(combo.cards),
      })),
      interactions: insight.interactions.map((item) => ({
        ...item,
        cards: known(item.cards),
      })),
    };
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

    const parsed = await this.run<TranslationResult>(
      {
        label: 'translation',
        system: SYSTEM_PROMPT,
        userMessage: `Translate these cards:\n\n${JSON.stringify(input, null, 2)}`,
        schema: OUTPUT_SCHEMA,
        effort: 'medium',
        maxTokens: 16000,
      },
      provider,
    );

    const knownIds = new Set(cards.map((card) => card.cardId));
    const result = new Map<number, string>();
    for (const { cardId, text } of parsed.translations ?? []) {
      if (knownIds.has(cardId) && text?.trim()) result.set(cardId, text.trim());
    }
    return result;
  }

  private run<T>(task: AiTask, provider: Provider): Promise<T> {
    return provider === 'claude-code'
      ? this.runWithClaudeCode<T>(task)
      : this.runWithApi<T>(task);
  }

  private async runWithApi<T>(task: AiTask): Promise<T> {
    let response: Anthropic.Beta.BetaMessage;
    try {
      // Streaming, so long answers are not cut off by HTTP timeouts.
      response = await this.getClient()
        .beta.messages.stream({
          model: MODEL,
          max_tokens: task.maxTokens,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system: task.system,
          output_config: {
            effort: task.effort,
            format: { type: 'json_schema', schema: task.schema },
          },
          messages: [{ role: 'user', content: task.userMessage }],
        })
        .finalMessage();
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError) {
        throw new ServiceUnavailableException(
          'AI is not configured (invalid Anthropic credentials)',
        );
      }
      if (error instanceof Anthropic.RateLimitError) {
        throw new BadGatewayException(
          `AI ${task.label} is rate limited, try again in a minute`,
        );
      }
      if (error instanceof Anthropic.APIError) {
        this.logger.error(`Anthropic API error ${error.status}`, error.message);
        throw new BadGatewayException(`AI ${task.label} failed`);
      }
      if (error instanceof Error && /credentials|api key/i.test(error.message)) {
        throw new ServiceUnavailableException(
          'AI is not configured (set ANTHROPIC_API_KEY on the server, or unset it to use Claude Code)',
        );
      }
      throw error;
    }

    if (response.stop_reason === 'refusal') {
      this.logger.warn(`AI ${task.label} was refused`, response.stop_details);
      throw new BadGatewayException(`AI ${task.label} was declined`);
    }
    if (response.stop_reason === 'max_tokens') {
      throw new BadGatewayException(`AI ${task.label} was cut off, try again`);
    }

    const textBlock = response.content.find(
      (block): block is Anthropic.Beta.BetaTextBlock => block.type === 'text',
    );
    if (!textBlock) {
      throw new BadGatewayException(`AI ${task.label} returned no text`);
    }
    return JSON.parse(textBlock.text) as T;
  }

  /**
   * Runs `claude -p` with structured output. Built-in tools, MCP servers,
   * hooks, slash commands and session history are all turned off: the CLI
   * is only used as a model call with the user's Claude Code login.
   */
  private async runWithClaudeCode<T>(task: AiTask): Promise<T> {
    // Empty working directory, so no project CLAUDE.md or settings are loaded.
    const workDir = await mkdtemp(join(tmpdir(), 'card-ai-'));
    try {
      const systemPromptFile = join(workDir, 'system-prompt.md');
      await writeFile(systemPromptFile, task.system, 'utf8');

      const args = [
        '-p',
        '--model',
        process.env.CLAUDE_CODE_MODEL || 'opus',
        '--effort',
        task.effort,
        '--output-format',
        'json',
        '--json-schema',
        JSON.stringify(task.schema),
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
        task.userMessage,
        workDir,
      );

      let output: {
        is_error?: boolean;
        subtype?: string;
        result?: string;
        structured_output?: T;
      };
      try {
        output = JSON.parse(stdout);
      } catch {
        this.logger.error(`Unexpected claude output: ${stdout.slice(0, 500)}`);
        throw new BadGatewayException('Claude Code returned unexpected output');
      }

      if (output.is_error || !output.structured_output) {
        const detail = output.result || output.subtype || 'no result';
        this.logger.error(`Claude Code ${task.label} failed: ${detail}`);
        if (/log ?in|auth|credential|sign/i.test(detail)) {
          throw new ServiceUnavailableException(
            'Claude Code is not signed in. Run `claude` and use /login, or set ANTHROPIC_API_KEY.',
          );
        }
        throw new BadGatewayException(`AI ${task.label} failed: ${detail}`);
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
      reject(new BadGatewayException('Claude Code took too long to answer'));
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
