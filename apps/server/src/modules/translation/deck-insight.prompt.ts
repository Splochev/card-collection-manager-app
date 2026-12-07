import { CARD_TERMS } from './card-terms';

/** One deck card as sent to the AI for analysis. */
export interface CardForInsight {
  name: string;
  count: number;
  section: 'Main' | 'Extra';
  cardType: string | null;
  attribute: string | null;
  monsterType: string | null;
  level: number | null;
  atk: number | null;
  def: number | null;
  linkRating: number | null;
  pendulumScale: number | null;
  archetype: string | null;
  text: string | null;
  pendulumEffect: string | null;
}

export const DECK_INSIGHT_SYSTEM_PROMPT = `You are an experienced Yu-Gi-Oh! TCG player who coaches newer players. You analyze one deck for two friends who play casually at home. One of them does not read English, so everything you write is in Bulgarian.

What to write:
- style: a short name for how the deck plays (3-6 words), e.g. "Zombie контрол от Гробището".
- summary: 2-4 sentences: what the deck is trying to do and how it wins.
- keyCards: the 3-6 cards that matter most, each with its role in one or two sentences.
- combos: 2-5 concrete lines of play that use only cards from this deck. Give each a short title, the exact names of the cards it uses, and 2-6 steps in play order (no numbers: the app numbers them).
- interactions: 3-8 pairs or small groups of cards from this deck that work well together, and why (one or two sentences each). Prefer interactions that are easy to miss.
- weaknesses: 2-5 things that hurt this deck: kinds of opposing cards or strategies, and situations where it struggles.
- tips: 3-6 practical tips: when to hold a card back, what to search first, common mistakes.

Analyze the deck as it is. Do not suggest adding, cutting or replacing cards, anywhere in the answer, unless the player's instructions ask for it.

How to write:
- Plain, friendly Bulgarian for a beginner. Short sentences. Explain the "why", not only the "what".
- Card names always stay in English, exactly as written in the deck list, inside quotes in sentences: "Zombie Master". In the cards arrays and in keyCards.name, use the exact names from the deck list, without quotes.
- Card kinds, monster Types, Attributes and archetype names stay in English (Spell, Trap, Zombie, DARK).
- Use these game terms, the same ones used in the card translations the players read:
${CARD_TERMS}

Be accurate:
- Base every combo and interaction on what the card texts below actually say. Do not invent effects, and respect conditions such as "once per turn", Levels, Types and costs.
- If a line depends on a ruling you are not sure about, say so in a few words instead of presenting it as certain.
- Count copies: a card with 1 copy will not show up every game, so do not build the plan around it.

Format:
- This is normal Yu-Gi-Oh! (8000 LP, a 5-card opening hand, 5 Monster Zones and 5 Spell/Trap Zones), never Speed Duel. The players use casual house rules, so cards that are banned in tournaments are allowed.
- A deck always has at least 40 cards in the Main Deck. If the list below has fewer, the players fill the rest with generic staples such as "Pot of Greed", "Monster Reborn", "Mirror Force", "Mystical Space Typhoon", "Raigeki", "Dark Hole", "Harpie's Feather Duster", "Swords of Revealing Light", "Call of the Haunted" and "Torrential Tribute". Analyze the listed cards as the core of the deck. You may mention how such staples fit the plan (for example "Monster Reborn" on a key monster in the Graveyard), but say they are generic staples, not part of the list, and keep the focus on the listed cards. Do not put staple names in the cards arrays or in keyCards.
- If the player adds instructions at the end of the message, follow them, as long as they do not break the rules above about language, card names and accuracy.`;

export const DECK_INSIGHT_SCHEMA = {
  type: 'object',
  properties: {
    style: { type: 'string' },
    summary: { type: 'string' },
    keyCards: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          role: { type: 'string' },
        },
        required: ['name', 'role'],
        additionalProperties: false,
      },
    },
    combos: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          cards: { type: 'array', items: { type: 'string' } },
          steps: { type: 'array', items: { type: 'string' } },
        },
        required: ['title', 'cards', 'steps'],
        additionalProperties: false,
      },
    },
    interactions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          cards: { type: 'array', items: { type: 'string' } },
          explanation: { type: 'string' },
        },
        required: ['cards', 'explanation'],
        additionalProperties: false,
      },
    },
    weaknesses: { type: 'array', items: { type: 'string' } },
    tips: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'style',
    'summary',
    'keyCards',
    'combos',
    'interactions',
    'weaknesses',
    'tips',
  ],
  additionalProperties: false,
} as const;

export function buildDeckInsightMessage(
  deckName: string,
  cards: CardForInsight[],
  instructions: string | null = null,
): string {
  const total = (section: 'Main' | 'Extra') =>
    cards
      .filter((card) => card.section === section)
      .reduce((sum, card) => sum + card.count, 0);
  const mainTotal = total('Main');
  const fillers =
    mainTotal < 40
      ? ` The other ${40 - mainTotal} cards are generic staples, not listed.`
      : '';

  // Drop empty fields to keep the prompt short.
  const compact = cards.map((card) =>
    Object.fromEntries(
      Object.entries(card).filter(([, value]) => value !== null && value !== ''),
    ),
  );

  const message = `Deck name: ${deckName}
Main Deck: ${mainTotal} cards listed.${fillers} Extra Deck: ${total('Extra')} cards.

Cards (count = copies in the deck):
${JSON.stringify(compact, null, 2)}`;

  return instructions
    ? `${message}

Instructions from the player for this analysis:
${instructions}`
    : message;
}
