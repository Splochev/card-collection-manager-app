import type { IDeckCard } from '@card-collection-manager-app/shared';
import { isAxiosError } from 'axios';

export const CARD_IMG_PLACEHOLDER =
  'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="100" height="145"%3E%3Crect width="100%25" height="100%25" fill="%23333"%2F%3E%3C%2Fsvg%3E';

const EXTRA_DECK_FRAMES = ['fusion', 'synchro', 'xyz', 'link'];

/** Fusion, Synchro, Xyz and Link monsters (also their Pendulum variants). */
export function isExtraDeckCard(card: IDeckCard): boolean {
  const frame = (card.frameType || '').toLowerCase();
  return EXTRA_DECK_FRAMES.some((f) => frame.startsWith(f));
}

export function totalCount(cards: IDeckCard[]): number {
  return cards.reduce((sum, card) => sum + card.count, 0);
}

/**
 * Parses a deck list. Accepted lines:
 *   3x Dark Magician  |  Dark Magician x3  |  Dark Magician (one copy)
 *   LOB-EN005 (set code)
 * Empty lines, section headers ("Monster:") and comments (#, !, //) are ignored.
 */
export function parseDeckList(text: string): { name: string; count: number }[] {
  const items = new Map<string, { name: string; count: number }>();

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line || /^(#|!|\/\/)/.test(line) || line.endsWith(':')) continue;

    let count = 1;
    let name = line;
    const prefix = /^(\d+)\s*x\s+(.+)$/i.exec(line);
    const suffix = /^(.+?)\s+x\s*(\d+)$/i.exec(line);
    if (prefix) {
      count = parseInt(prefix[1], 10);
      name = prefix[2];
    } else if (suffix) {
      name = suffix[1];
      count = parseInt(suffix[2], 10);
    }

    name = name.trim();
    if (!name || count < 1) continue;

    const key = name.toLowerCase();
    const existing = items.get(key);
    if (existing) existing.count += count;
    else items.set(key, { name, count });
  }

  return [...items.values()];
}

export function deckToText(cards: IDeckCard[]): string {
  const main = cards.filter((c) => !isExtraDeckCard(c));
  const extra = cards.filter(isExtraDeckCard);
  const lines = main.map((c) => `${c.count}x ${c.name}`);
  if (extra.length) {
    lines.push('', 'Extra Deck:', ...extra.map((c) => `${c.count}x ${c.name}`));
  }
  return lines.join('\n');
}

export function errorMessage(error: unknown, fallback: string): string {
  if (isAxiosError(error)) {
    const message = error.response?.data?.message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message)) return message.join(', ');
  }
  return fallback;
}
