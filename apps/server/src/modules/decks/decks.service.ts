import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type {
  ICardSearchResult,
  IDeck,
  IDeckCard,
  IDeckImportResult,
  IDeckSummary,
} from '@card-collection-manager-app/shared';
import { Deck } from '../../database/entities/deck.entity';
import { DeckCard } from '../../database/entities/deck-card.entity';
import { CardTranslation } from '../../database/entities/card-translation.entity';
import { CardEntity } from '../../database/entities/card.entity';
import { CardEditions } from '../../database/entities/card-editions.entity';
import { TranslationService } from '../translation/translation.service';
import type { CardForInsight } from '../translation/deck-insight.prompt';
import { DeckImportItemDto } from './dto/deck.dto';

const LANGUAGE = 'bg';

/** Shown instead of a translation on Normal (non-effect) monsters. */
const NORMAL_MONSTER_TEXT =
  'Normal чудовище – няма ефект.\nТекстът на картата е само описание (история) и не влияе на играта.';

/**
 * Normal monsters (yellow frame) have no effect, only flavor text.
 * Normal Pendulum monsters are excluded: their Pendulum effect is real.
 */
function isNormalMonster(card: { frameType: string | null }): boolean {
  return (card.frameType || '').toLowerCase() === 'normal';
}

/** Fusion, Synchro, Xyz and Link monsters (Pendulum ones too) live in the Extra Deck. */
function isExtraDeckFrame(frameType: string | null): boolean {
  return /^(fusion|synchro|xyz|link)/i.test(frameType || '');
}

/** Identifies the deck's cards and counts, to tell when an analysis is stale. */
function deckSignature(cards: { cardId: number; count: number }[]): string {
  return cards
    .map((card) => `${card.cardId}x${card.count}`)
    .sort()
    .join(',');
}

const CARD_SET_CODE_REGEX = /^[A-Z0-9]{3,6}-[A-Z0-9]{3,6}$/i;

@Injectable()
export class DecksService {
  constructor(
    @InjectRepository(Deck)
    private readonly deckRepository: Repository<Deck>,
    @InjectRepository(DeckCard)
    private readonly deckCardRepository: Repository<DeckCard>,
    @InjectRepository(CardTranslation)
    private readonly translationRepository: Repository<CardTranslation>,
    @InjectRepository(CardEntity)
    private readonly cardRepository: Repository<CardEntity>,
    @InjectRepository(CardEditions)
    private readonly cardEditionsRepository: Repository<CardEditions>,
    private readonly translationService: TranslationService,
  ) {}

  async listDecks(userId: number): Promise<IDeckSummary[]> {
    const rows: Array<{
      id: number;
      name: string;
      updatedAt: Date;
      totalCards: string | null;
      uniqueCards: string | null;
      coverImageUrl: string | null;
    }> = await this.deckRepository.query(
      `
      SELECT
        d."id", d."name", d."updatedAt",
        COALESCE(SUM(dc."count"), 0) AS "totalCards",
        COUNT(dc."id") AS "uniqueCards",
        (
          SELECT c."imageUrl" FROM "deck-cards" dc2
          JOIN "cards" c ON c."id" = dc2."cardId"
          WHERE dc2."deckId" = d."id"
          ORDER BY dc2."count" DESC, dc2."id" ASC
          LIMIT 1
        ) AS "coverImageUrl"
      FROM "decks" d
      LEFT JOIN "deck-cards" dc ON dc."deckId" = d."id"
      WHERE d."userId" = $1
      GROUP BY d."id"
      ORDER BY d."updatedAt" DESC
    `,
      [userId],
    );

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      updatedAt: new Date(row.updatedAt).toISOString(),
      totalCards: Number(row.totalCards ?? 0),
      uniqueCards: Number(row.uniqueCards ?? 0),
      coverImageUrl: row.coverImageUrl,
    }));
  }

  async createDeck(userId: number, name: string): Promise<IDeckSummary> {
    const deck = await this.deckRepository.save(
      this.deckRepository.create({ userId, name: name.trim() }),
    );
    return {
      id: deck.id,
      name: deck.name,
      updatedAt: deck.updatedAt.toISOString(),
      totalCards: 0,
      uniqueCards: 0,
      coverImageUrl: null,
    };
  }

  async renameDeck(userId: number, deckId: number, name: string) {
    const deck = await this.getOwnedDeck(userId, deckId);
    deck.name = name.trim();
    await this.deckRepository.save(deck);
  }

  async deleteDeck(userId: number, deckId: number) {
    const deck = await this.getOwnedDeck(userId, deckId);
    await this.deckRepository.remove(deck);
  }

  async getDeck(userId: number, deckId: number): Promise<IDeck> {
    const deck = await this.getOwnedDeck(userId, deckId);

    const cards: IDeckCard[] = await this.deckCardRepository.query(
      `
      SELECT
        c."id" AS "cardId",
        dc."count" AS "count",
        c."name" AS "name",
        c."imageUrl" AS "imageUrl",
        c."type" AS "type",
        c."humanReadableCardType" AS "humanReadableCardType",
        c."frameType" AS "frameType",
        c."desc" AS "desc",
        c."pend_desc" AS "pend_desc",
        c."monster_desc" AS "monster_desc",
        t."text" AS "translation",
        COALESCE(t."isAiGenerated", false) AS "translationIsAi"
      FROM "deck-cards" dc
      JOIN "cards" c ON c."id" = dc."cardId"
      LEFT JOIN "card-translations" t
        ON t."cardId" = c."id" AND t."userId" = $2 AND t."language" = $3
      WHERE dc."deckId" = $1
      ORDER BY dc."position" ASC, dc."id" ASC
    `,
      [deck.id, userId, LANGUAGE],
    );

    return {
      id: deck.id,
      name: deck.name,
      cards,
      insight: deck.insight,
      insightGeneratedAt: deck.insightGeneratedAt?.toISOString() ?? null,
      insightIsStale:
        !!deck.insight && deck.insightSignature !== deckSignature(cards),
      insightInstructions: deck.insightInstructions,
    };
  }

  /**
   * Adds cards by name (or set code) to a deck. Copies of a card that is
   * already in the deck are added on top of the existing count.
   */
  async importCards(
    userId: number,
    deckId: number,
    items: DeckImportItemDto[],
  ): Promise<IDeckImportResult> {
    const deck = await this.getOwnedDeck(userId, deckId);
    const notFound: string[] = [];
    let added = 0;
    // New cards go to the end of the deck.
    const { maxPosition } = (await this.deckCardRepository
      .createQueryBuilder('dc')
      .select('COALESCE(MAX(dc.position), -1)', 'maxPosition')
      .where('dc.deckId = :deckId', { deckId: deck.id })
      .getRawOne<{ maxPosition: number }>()) ?? { maxPosition: -1 };
    let nextPosition = Number(maxPosition) + 1;

    for (const item of items) {
      const card = await this.findCard(item.name.trim());
      if (!card) {
        notFound.push(item.name);
        continue;
      }

      const existing = await this.deckCardRepository.findOne({
        where: { deckId: deck.id, cardId: card.id },
      });
      if (existing) {
        existing.count += item.count;
        await this.deckCardRepository.save(existing);
      } else {
        await this.deckCardRepository.save(
          this.deckCardRepository.create({
            deckId: deck.id,
            cardId: card.id,
            count: item.count,
            position: nextPosition++,
          }),
        );
      }
      added += item.count;
    }

    await this.touch(deck);
    return { added, notFound };
  }

  async setCardCount(
    userId: number,
    deckId: number,
    cardId: number,
    count: number,
  ) {
    const deck = await this.getOwnedDeck(userId, deckId);
    if (count <= 0) {
      await this.deckCardRepository.delete({ deckId: deck.id, cardId });
    } else {
      const existing = await this.deckCardRepository.findOne({
        where: { deckId: deck.id, cardId },
      });
      if (!existing) throw new NotFoundException('Card is not in this deck');
      existing.count = count;
      await this.deckCardRepository.save(existing);
    }
    await this.touch(deck);
  }

  /**
   * Saves the order of the deck's cards. `cardIds` lists the cards in their
   * new order; cards left out keep their place after the listed ones.
   */
  async reorderCards(userId: number, deckId: number, cardIds: number[]) {
    const deck = await this.getOwnedDeck(userId, deckId);
    const deckCards = await this.deckCardRepository.find({
      where: { deckId: deck.id },
      order: { position: 'ASC', id: 'ASC' },
    });

    const listed = new Set(cardIds);
    const known = new Set(deckCards.map((dc) => dc.cardId));
    if (cardIds.some((id) => !known.has(id))) {
      throw new NotFoundException('Card is not in this deck');
    }

    const ordered = [
      ...cardIds,
      ...deckCards.filter((dc) => !listed.has(dc.cardId)).map((dc) => dc.cardId),
    ];

    await this.deckCardRepository.manager.transaction(async (manager) => {
      await Promise.all(
        ordered.map((cardId, position) =>
          manager.update(DeckCard, { deckId: deck.id, cardId }, { position }),
        ),
      );
    });
    await this.touch(deck);
  }

  /**
   * Creates AI translations for the deck's unique cards. By default only
   * cards without a translation are sent to the AI.
   */
  async translateDeck(
    userId: number,
    deckId: number,
    options: { cardIds?: number[]; overwrite?: boolean },
  ): Promise<IDeck> {
    const deck = await this.getDeck(userId, deckId);

    let cards = deck.cards;
    if (options.cardIds?.length) {
      const wanted = new Set(options.cardIds);
      cards = cards.filter((card) => wanted.has(card.cardId));
    }
    if (!options.overwrite) {
      cards = cards.filter((card) => !card.translation);
    }
    cards = cards.filter(
      (card) => card.desc || card.pend_desc || card.monster_desc,
    );

    if (cards.length > 0) {
      // Normal monsters only have flavor text, so they get a fixed note
      // instead of an AI translation.
      const normal = cards.filter(isNormalMonster);
      const withEffect = cards.filter((card) => !isNormalMonster(card));

      const translations = withEffect.length
        ? await this.translationService.translateCards(withEffect)
        : new Map<number, string>();
      for (const card of normal) translations.set(card.cardId, NORMAL_MONSTER_TEXT);

      if (translations.size > 0) {
        await this.translationRepository.upsert(
          [...translations].map(([cardId, text]) => ({
            userId,
            cardId,
            language: LANGUAGE,
            text,
            isAiGenerated: true,
          })),
          ['userId', 'cardId', 'language'],
        );
      }
    }

    return this.getDeck(userId, deckId);
  }

  /**
   * Asks the AI for a strategy analysis of the deck (game plan, combos, card
   * interactions, weaknesses, tips) and saves it on the deck.
   */
  async generateInsight(
    userId: number,
    deckId: number,
    instructions?: string,
  ): Promise<IDeck> {
    const deck = await this.getOwnedDeck(userId, deckId);

    const rows: Array<{
      cardId: number;
      count: number;
      name: string;
      type: string;
      humanReadableCardType: string | null;
      frameType: string | null;
      attribute: string | null;
      race: string | null;
      level: number | null;
      atk: number | null;
      def: number | null;
      linkval: number | null;
      scale: number | null;
      archetype: string | null;
      desc: string | null;
      pend_desc: string | null;
      monster_desc: string | null;
    }> = await this.deckCardRepository.query(
      `
      SELECT
        c."id" AS "cardId", dc."count", c."name", c."type",
        c."humanReadableCardType", c."frameType", c."attribute", c."race",
        c."level", c."atk", c."def", c."linkval", c."scale", c."archetype",
        c."desc", c."pend_desc", c."monster_desc"
      FROM "deck-cards" dc
      JOIN "cards" c ON c."id" = dc."cardId"
      WHERE dc."deckId" = $1
      ORDER BY dc."position" ASC, dc."id" ASC
    `,
      [deck.id],
    );
    if (rows.length === 0) {
      throw new BadRequestException('Add cards to the deck first');
    }

    const cards: CardForInsight[] = rows.map((row) => {
      const isMonster = /monster/i.test(row.type);
      return {
        name: row.name,
        count: row.count,
        section: isExtraDeckFrame(row.frameType) ? 'Extra' : 'Main',
        cardType: row.humanReadableCardType || row.type,
        attribute: row.attribute,
        monsterType: isMonster ? row.race : null,
        level: row.level,
        atk: row.atk,
        def: row.def,
        linkRating: row.linkval,
        pendulumScale: row.scale,
        archetype: row.archetype,
        text: row.pend_desc ? row.monster_desc : row.desc,
        pendulumEffect: row.pend_desc,
      };
    });

    const extra = instructions?.trim() || null;
    const insight = await this.translationService.analyzeDeck(
      deck.name,
      cards,
      extra,
    );
    deck.insight = insight;
    deck.insightInstructions = extra;
    deck.insightGeneratedAt = new Date();
    deck.insightSignature = deckSignature(rows);
    await this.deckRepository.save(deck);

    return this.getDeck(userId, deckId);
  }

  async saveTranslation(userId: number, cardId: number, text: string) {
    const card = await this.cardRepository.findOne({ where: { id: cardId } });
    if (!card) throw new NotFoundException('Card not found');

    if (!text.trim()) {
      await this.translationRepository.delete({
        userId,
        cardId,
        language: LANGUAGE,
      });
      return;
    }

    await this.translationRepository.upsert(
      { userId, cardId, language: LANGUAGE, text, isAiGenerated: false },
      ['userId', 'cardId', 'language'],
    );
  }

  /** Card name autocomplete: names starting with the query come first. */
  async searchCards(query: string): Promise<ICardSearchResult[]> {
    const q = query.trim();
    if (q.length < 2) return [];
    const escaped = q.replace(/[\\%_]/g, '\\$&');

    return this.cardRepository
      .createQueryBuilder('c')
      .select([
        'c.id AS "cardId"',
        'c.name AS "name"',
        'c.imageUrl AS "imageUrl"',
        'c.humanReadableCardType AS "humanReadableCardType"',
      ])
      .where('c.name ILIKE :contains', { contains: `%${escaped}%` })
      .orderBy('CASE WHEN c.name ILIKE :prefix THEN 0 ELSE 1 END', 'ASC')
      .addOrderBy('c.name', 'ASC')
      .setParameter('prefix', `${escaped}%`)
      .limit(20)
      .getRawMany<ICardSearchResult>();
  }

  private async findCard(nameOrCode: string): Promise<CardEntity | null> {
    if (CARD_SET_CODE_REGEX.test(nameOrCode)) {
      const edition = await this.cardEditionsRepository.findOne({
        where: { cardNumber: nameOrCode.toUpperCase() },
      });
      if (edition) {
        return this.cardRepository.findOne({ where: { id: edition.cardId } });
      }
    }

    return this.cardRepository
      .createQueryBuilder('c')
      .where('c.name ILIKE :name', {
        // Exact, case-insensitive match: escape LIKE wildcards.
        name: nameOrCode.replace(/[\\%_]/g, '\\$&'),
      })
      .getOne();
  }

  private async getOwnedDeck(userId: number, deckId: number): Promise<Deck> {
    const deck = await this.deckRepository.findOne({
      where: { id: deckId, userId },
    });
    if (!deck) throw new NotFoundException('Deck not found');
    return deck;
  }

  /** Bumps updatedAt so recently edited decks are listed first. */
  private async touch(deck: Deck) {
    await this.deckRepository.update({ id: deck.id }, { name: deck.name });
  }
}
