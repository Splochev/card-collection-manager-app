import type { IDeckInsight } from './deck-insight';

export interface IDeckSummary {
  id: number;
  name: string;
  /** Total number of cards, counting copies. */
  totalCards: number;
  /** Number of different cards. */
  uniqueCards: number;
  coverImageUrl: string | null;
  updatedAt: string;
}

export interface IDeckCard {
  cardId: number;
  count: number;
  name: string;
  imageUrl: string | null;
  type: string;
  humanReadableCardType: string | null;
  frameType: string | null;
  desc: string | null;
  pend_desc: string | null;
  monster_desc: string | null;
  /** Bulgarian translation of the card text, or null if not translated yet. */
  translation: string | null;
  translationIsAi: boolean;
}

export interface IDeck {
  id: number;
  name: string;
  cards: IDeckCard[];
  /** AI analysis of the deck, or null if it was never generated. */
  insight: IDeckInsight | null;
  insightGeneratedAt: string | null;
  /** True when cards were added, removed or changed after the analysis. */
  insightIsStale: boolean;
  /** The player's extra instructions for the last analysis, if any. */
  insightInstructions: string | null;
}

export interface IDeckImportResult {
  added: number;
  notFound: string[];
}

export interface ICardSearchResult {
  cardId: number;
  name: string;
  imageUrl: string | null;
  humanReadableCardType: string | null;
}
