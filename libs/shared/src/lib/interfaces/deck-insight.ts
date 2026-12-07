/** AI analysis of a deck, written in Bulgarian. Card names stay in English. */
export interface IDeckInsight {
  /** Short name for the deck's play style, e.g. "Zombie контрол от Гробището". */
  style: string;
  /** What the deck tries to do, in a few sentences. */
  summary: string;
  keyCards: IDeckInsightKeyCard[];
  combos: IDeckInsightCombo[];
  /** Pairs or small groups of cards that work well together. */
  interactions: IDeckInsightInteraction[];
  weaknesses: string[];
  tips: string[];
}

export interface IDeckInsightKeyCard {
  /** Exact card name from the deck. */
  name: string;
  role: string;
}

export interface IDeckInsightCombo {
  title: string;
  /** Exact names of the deck cards the combo uses. */
  cards: string[];
  steps: string[];
}

export interface IDeckInsightInteraction {
  /** Exact names of the deck cards involved. */
  cards: string[];
  explanation: string;
}
