import type {
  ICardSearchResult,
  IDeck,
  IDeckImportResult,
  IDeckSummary,
} from '@card-collection-manager-app/shared';
import type SDK from './SDK';
import type { IHttpClient } from '../services/httpClient';

/**
 * DecksManager - deck CRUD and AI translation of deck cards.
 */
export default class DecksManager {
  private sdk: SDK;

  constructor(sdk: SDK) {
    this.sdk = sdk;
  }

  private get httpClient(): IHttpClient {
    return this.sdk.getHttpClient();
  }

  private get url(): string {
    return `${this.sdk.systemUrl}/decks`;
  }

  async getDecks(): Promise<IDeckSummary[]> {
    const { data } = await this.httpClient.get<IDeckSummary[]>(this.url);
    return data;
  }

  async createDeck(name: string): Promise<IDeckSummary> {
    const { data } = await this.httpClient.post<IDeckSummary>(this.url, {
      name,
    });
    return data;
  }

  async renameDeck(deckId: number, name: string): Promise<void> {
    await this.httpClient.patch(`${this.url}/${deckId}`, { name });
  }

  async deleteDeck(deckId: number): Promise<void> {
    await this.httpClient.delete(`${this.url}/${deckId}`);
  }

  async getDeck(deckId: number): Promise<IDeck> {
    const { data } = await this.httpClient.get<IDeck>(`${this.url}/${deckId}`);
    return data;
  }

  /** Card name autocomplete over every card in the database. */
  async searchCards(
    query: string,
    signal?: AbortSignal,
  ): Promise<ICardSearchResult[]> {
    const { data } = await this.httpClient.get<ICardSearchResult[]>(
      `${this.url}/card-search`,
      { params: { q: query }, signal },
    );
    return data;
  }

  /** Adds cards by name or set code; copies add up with existing ones. */
  async importCards(
    deckId: number,
    items: { name: string; count: number }[],
  ): Promise<IDeckImportResult> {
    const { data } = await this.httpClient.post<IDeckImportResult>(
      `${this.url}/${deckId}/cards`,
      { items },
    );
    return data;
  }

  /** Sets how many copies of a card the deck has; 0 removes it. */
  async setCardCount(
    deckId: number,
    cardId: number,
    count: number,
  ): Promise<void> {
    await this.httpClient.put(`${this.url}/${deckId}/cards/${cardId}`, {
      count,
    });
  }

  /** Saves the order of the deck's cards (card ids in their new order). */
  async reorderCards(deckId: number, cardIds: number[]): Promise<void> {
    await this.httpClient.put(`${this.url}/${deckId}/order`, { cardIds });
  }

  /**
   * Asks the AI to translate the deck's cards to Bulgarian.
   * Without options, only cards that have no translation yet are translated.
   */
  async translateDeck(
    deckId: number,
    options: { cardIds?: number[]; overwrite?: boolean } = {},
  ): Promise<IDeck> {
    const { data } = await this.httpClient.post<IDeck>(
      `${this.url}/${deckId}/translate`,
      options,
      // AI translation of a whole deck can take a while.
      { timeout: 5 * 60 * 1000 },
    );
    return data;
  }

  /**
   * Asks the AI for a strategy analysis of the deck (game plan, combos,
   * card interactions, tips) and returns the deck with it.
   */
  async generateInsight(deckId: number, instructions?: string): Promise<IDeck> {
    const { data } = await this.httpClient.post<IDeck>(
      `${this.url}/${deckId}/insight`,
      { instructions },
      // The analysis thinks about the whole deck and can take a few minutes.
      { timeout: 8 * 60 * 1000 },
    );
    return data;
  }

  /** Saves the user's own translation of a card (empty text deletes it). */
  async saveTranslation(cardId: number, text: string): Promise<void> {
    await this.httpClient.put(`${this.url}/translations/${cardId}`, { text });
  }
}
