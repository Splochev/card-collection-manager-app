import * as fs from 'fs';
import * as path from 'path';
import * as cheerio from 'cheerio';
import axios, { AxiosResponse } from 'axios';
import { AppDataSource } from '../db';
import { CardEditions } from '../entities/card-editions.entity';
import { CardEntity } from '../entities/card.entity';
import {
  sanitizeCardSetCode,
  sanitizeCollectionName,
  validateUrl,
} from '../utils/validation.utils';
import { IsNull, In } from 'typeorm';
import {
  RARITIES,
  ICard,
  CardDto,
  ScrapeCardDto,
  CardApiResponse,
  CardQueryDto,
  SKIP_URLS,
} from '@card-collection-manager-app/shared';

function formatCardData(card: ICard, cardQuery: CardQueryDto): CardDto {
  const {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    id,
    name,
    type,
    desc,
    race,
    imageUrl,
    typeline,
    atk,
    def,
    level,
    attribute,
    linkval,
    linkmarkers,
    pend_desc,
    monster_desc,
    scale,
    humanReadableCardType,
    frameType,
    archetype,
    ...rest
  } = card;

  const parsedCard = {
    name,
    type,
    desc,
    race,
    imageUrl:
      imageUrl ||
      (rest['card_images'] as { image_url?: string }[] | undefined)?.[0]
        ?.image_url,
    typeline,
    atk,
    def,
    level,
    attribute,
    linkval,
    linkmarkers,
    pend_desc,
    monster_desc,
    scale,
    humanReadableCardType,
    frameType,
    archetype,
    cardId: cardQuery.id,
    cardSet: cardQuery.cardSet,
    cardSetNames: cardQuery.cardSetNames || [],
  };

  return parsedCard as unknown as CardDto;
}

async function upsertCardsFromSet(cardSetName: string) {
  const response: AxiosResponse<CardApiResponse> = await axios.get(
    `https://db.ygoprodeck.com/api/v7/cardinfo.php?cardset=${encodeURIComponent(
      cardSetName,
    )}`,
  );

  const placeHolders: string[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const values: any[] = [];

  response.data.data.map((card: ICard) => {
    const formattedCard = formatCardData(card, {
      cardSet: cardSetName,
      id: card.id.toString(),
      cardSetNames: [cardSetName],
    });

    values.push(
      formattedCard.name,
      formattedCard.cardSetNames,
      formattedCard.type,
      formattedCard.desc,
      formattedCard.race,
      formattedCard.cardId,
      formattedCard.imageUrl,
      formattedCard.typeline,
      formattedCard.atk,
      formattedCard.def,
      formattedCard.level,
      formattedCard.attribute,
      formattedCard.linkval,
      formattedCard.linkmarkers,
      formattedCard.pend_desc,
      formattedCard.monster_desc,
      formattedCard.scale,
      formattedCard.humanReadableCardType,
      formattedCard.frameType,
      formattedCard.archetype,
    );

    placeHolders.push(
      `($${values.length - 19}, $${values.length - 18}, $${values.length - 17}, $${values.length - 16}, $${values.length - 15}, $${values.length - 14}, $${values.length - 13}, $${values.length - 12}, $${values.length - 11}, $${values.length - 10}, $${values.length - 9}, $${values.length - 8}, $${values.length - 7}, $${values.length - 6}, $${values.length - 5}, $${values.length - 4}, $${values.length - 3}, $${values.length - 2}, $${values.length - 1}, $${values.length})`,
    );
  });

  values.push(cardSetName);

  await AppDataSource.query(
    `
      INSERT INTO "cards" ("name", "cardSetNames", "type", "desc", "race", "cardId", "imageUrl", "typeline", "atk", "def", "level", "attribute", "linkval", "linkmarkers", "pend_desc", "monster_desc", "scale", "humanReadableCardType", "frameType", "archetype")
      VALUES ${placeHolders.join(', ')}
      ON CONFLICT ("name") DO UPDATE
        SET "cardSetNames" = array_append("cards"."cardSetNames", $${values.length})
    `,
    values,
  );
}

export async function saveCards(
  collectionName: string,
  cards: ScrapeCardDto[],
) {
  const missingCards: ScrapeCardDto[] = [];

  try {
    await upsertCardsFromSet(collectionName);
    const names = cards.map((card) => card.Name);
    const cardRepository = AppDataSource.getRepository(CardEntity);
    const cardsFromDb = await cardRepository.find({
      where: { name: In(names) },
      order: { name: 'ASC' },
    });

    const cardsMap: Record<string, number> = {};
    cardsFromDb.forEach((card) => {
      cardsMap[card.name] = card.id;
    });

    const cardEditions: CardEditions[] = [];
    cards.forEach((cardEdition) => {
      let rarity = cardEdition['Rarity'] || '';

      const rarities: string[] = [];
      const sortedRarities = RARITIES.sort((a, b) => b.length - a.length);
      for (const _rarity of sortedRarities) {
        if ((rarity || '').includes(_rarity)) {
          rarities.push(_rarity);
          rarity = rarity.replace(_rarity, '').trim();
        }
      }

      const obj = {
        cardNumber: cardEdition['Card Number'] || cardEdition['Set number'],
        cardSetName: cardEdition['Collection Name'],
        name: cardEdition['Name'],
        cardId: cardsMap[cardEdition['Name']],
        rarities,
      } as CardEditions;

      if (
        !obj.cardNumber ||
        !obj.cardSetName ||
        !obj.name ||
        !obj.rarities?.length ||
        !obj.cardId
      ) {
        missingCards.push(cardEdition);
        return;
      }

      cardEditions.push(obj);
    });

    const cardEditionsRepository = AppDataSource.getRepository(CardEditions);
    await cardEditionsRepository
      .createQueryBuilder()
      .insert()
      .into(CardEditions)
      .values(cardEditions)
      .orIgnore()
      .execute();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } catch (e: any) {
    if (
      !e?.response?.data?.error &&
      typeof !e?.response?.data?.error === 'string' &&
      !e?.response?.data?.error?.includes('No card matching your query')
    ) {
      const collectionNameWithNoSpecialChars = collectionName.replace(
        /[^\w\s]/gi,
        '',
      );
      // TODO FIX PATH
      // C:\Users\Stani\work\card-collection-manager-app\apps\scrape-service\src
      const seedFilePath = path.join(
        __dirname,
        `../../../../src/logs/${collectionNameWithNoSpecialChars}.json`,
      );

      fs.writeFileSync(
        seedFilePath,
        JSON.stringify({
          collectionName,
          error: JSON.stringify(e, null, 2),
          cards: cards.map((card) => ({
            name: card.Name,
            cardNumber: card['Card Number'],
          })),
        }),
      );
    }
  }

  if (missingCards.length) {
    // TODO FIX PATH
    // C:\Users\Stani\work\card-collection-manager-app\apps\scrape-service\src
    const seedFilePath = path.join(
      __dirname,
      `../../../../src/logs/missingCards.json`,
    );

    let existingData: ScrapeCardDto[] = [];
    if (fs.existsSync(seedFilePath)) {
      const fileContent = fs.readFileSync(seedFilePath, 'utf-8');
      try {
        existingData = JSON.parse(fileContent);
      } catch {
        existingData = [];
      }
    }

    const updatedData = [...existingData, ...missingCards];
    fs.writeFileSync(seedFilePath, JSON.stringify(updatedData, null, 2));
  }
}

/**
 * Returns the wiki's own spelling of a page title, matched case-insensitively.
 * Falls back to the given name when the wiki has no exact match.
 */
async function resolveWikiTitle(name: string): Promise<string> {
  try {
    const { data } = await axios.get<[string, string[]]>(
      'https://yugioh.fandom.com/api.php',
      {
        params: {
          action: 'opensearch',
          search: name,
          limit: 10,
          namespace: 0,
          format: 'json',
        },
        headers: { 'User-Agent': 'card-collection-manager/1.0' },
        timeout: 30000,
      },
    );
    const wanted = name.trim().toLowerCase();
    return data[1]?.find((title) => title.toLowerCase() === wanted) ?? name;
  } catch {
    return name;
  }
}

/**
 * Loads a wiki page's rendered HTML through the MediaWiki API.
 * Fandom serves a Cloudflare challenge to headless browsers on the normal
 * page URL, but the API returns the same content without it.
 */
async function fetchWikiPageHtml(pageTitle: string): Promise<string> {
  const { data } = await axios.get<{
    parse?: { text: string };
    error?: { code: string; info: string };
  }>('https://yugioh.fandom.com/api.php', {
    params: {
      action: 'parse',
      page: pageTitle,
      prop: 'text',
      redirects: 1,
      format: 'json',
      formatversion: 2,
    },
    headers: { 'User-Agent': 'card-collection-manager/1.0' },
    timeout: 60000,
  });

  if (data.error || !data.parse) {
    throw new Error(
      `Wiki page "${pageTitle}" could not be loaded: ${data.error?.info ?? 'empty response'}`,
    );
  }
  return data.parse.text;
}

/**
 * Reads every English card list table on a set page. Large sets (e.g.
 * Speed Duel boxes) split their cards over several tables, one per section.
 */
function parseCardTables(
  pageHtml: string,
  collectionName: string,
): Record<string, string>[] {
  const $ = cheerio.load(pageHtml);
  const rows: Record<string, string>[] = [];
  const seenCardNumbers = new Set<string>();

  // Sets printed in several languages have one tab per language; the first
  // (current) tab is English. Pages without tabs keep all their tables.
  const tables = $('table.sortable').filter((_, table) => {
    const tab = $(table).closest('.wds-tab__content');
    return tab.length === 0 || tab.hasClass('wds-is-current');
  });

  tables.each((_, table) => {
    const headers: string[] = [];

    $(table)
      .find('tr')
      .each((rowIdx, row) => {
        const rowData = $(row)
          .find('th, td')
          .map((_, cell) => $(cell).text().trim())
          .get();

        if (rowIdx === 0) {
          headers.push(...rowData);
          const index = headers.findIndex((h) =>
            ['card number', 'set number'].includes(h.toLowerCase()),
          );
          if (index !== -1) headers[index] = 'Card Number';
          return;
        }

        // Not a card list (no card number column): skip the table.
        if (!headers.includes('Card Number')) return;

        const rowObject: Record<string, string> = {
          'Collection Name': collectionName,
        };
        rowData.forEach((val, i) => {
          val = val.replace(/"/g, '').trim();
          val = val.replace(/\s*\(.*?\)\s*/g, '').trim();
          rowObject[headers[i] || `col${i}`] = val;
        });

        const cardNumber = rowObject['Card Number'];
        if (cardNumber && seenCardNumbers.has(cardNumber)) return;
        if (cardNumber) seenCardNumbers.add(cardNumber);
        rows.push(rowObject);
      });
  });

  return rows;
}

export async function scrapeCardCollection(
  collectionName: string,
  failedExtractions: Set<string>,
) {
  // Sanitize inputs
  const sanitizedCollectionName = sanitizeCollectionName(collectionName);
  // Wiki titles are case-sensitive; the typed name may not be
  // (e.g. "SPEED DUEL GX: DUELISTS OF SHADOWS").
  collectionName = await resolveWikiTitle(sanitizedCollectionName);
  const urlCollectionName = collectionName.replace(/ /g, '_');
  const url = `https://yugioh.fandom.com/wiki/${urlCollectionName}`;

  // Validate URL before using it
  validateUrl(url, 'yugioh.fandom.com');

  if (SKIP_URLS[url]) {
    console.log(`Skipping ${collectionName} as it is in the skip list.`);
    return;
  }

  failedExtractions.add(url);

  const pageHtml = await fetchWikiPageHtml(urlCollectionName);
  const rows = parseCardTables(pageHtml, collectionName);

  if (!rows.length) {
    console.error(`No card table found on the page for ${collectionName}.`);
    return;
  }

  await saveCards(collectionName, rows as unknown as ScrapeCardDto[]);

  console.log(`Scraped ${collectionName} successfully!`);
  failedExtractions.delete(url);
}

export async function scrapeCards(collectionNames: string[]): Promise<void> {
  console.log('Scraping started...');
  // delete everything from folder logs
  // TODO FIX PATH from C:\Users\Stani\work\card-collection-manager-app\apps\scrape-service\dist\src\logs
  // to  C:\Users\Stani\work\card-collection-manager-app\apps\scrape-service\src 
  const logsPath = path.join(__dirname, `../../../../src/logs`);
  fs.rmSync(logsPath, { recursive: true, force: true });
  fs.mkdirSync(logsPath, { recursive: true });

  const namesToScrape = [...collectionNames].reverse();
  const failedExtractions: Set<string> = new Set();
  while (namesToScrape.length) {
    const collectionName = namesToScrape.pop() || '';
    try {
      await scrapeCardCollection(collectionName, failedExtractions);
    } catch (error) {
      const message =
        error instanceof Error ? error.message.toUpperCase() : String(error);
      if (
        message.includes('ERR_SOCKET_NOT_CONNECTED') ||
        message.includes('ERR_CONNECTION_CLOSED') ||
        message.includes('ERR_CERT_VERIFIER_CHANGED') ||
        message.includes('ERR_NAME_NOT_RESOLVED')
      ) {
        namesToScrape.push(collectionName);
        await new Promise((r) => setTimeout(r, 20000));
      } else {
        console.error(`Error scraping ${collectionName}:`, error);
      }
    }
  }

  if (failedExtractions.size) {
    const seedFilePath = path.join(
      __dirname,
      // TODO FIX PATH
      // C:\Users\Stani\work\card-collection-manager-app\apps\scrape-service\src
      `../../../../src/logs/scrape.status.json`,
    );

    fs.writeFileSync(
      seedFilePath,
      JSON.stringify([...failedExtractions], null, 2),
    );
    console.log('Scrape completed...');
  }
}
/**
 * Builds the Cardmarket link for a card printing: a search for its set code,
 * which shows that exact printing. Cardmarket blocks automated browsers
 * (Cloudflare challenge), so the link is built instead of scraped; it opens
 * fine in the user's own browser.
 */
export function buildMarketplaceUrl(cardSetCode: string): string {
  const url = new URL('https://www.cardmarket.com/en/YuGiOh/Products/Search');
  url.searchParams.set('searchString', sanitizeCardSetCode(cardSetCode));
  return url.toString();
}

export async function getMarketplaceUrl(cardSetCode: string): Promise<string> {
  const sanitizedCardSetCode = sanitizeCardSetCode(cardSetCode);
  const editionRepo = AppDataSource.getRepository(CardEditions);
  const cardEdition = await editionRepo.findOne({
    where: { cardNumber: sanitizedCardSetCode },
  });

  if (cardEdition?.marketURL) {
    return cardEdition.marketURL;
  }

  const url = buildMarketplaceUrl(sanitizedCardSetCode);
  await editionRepo.update(
    { cardNumber: sanitizedCardSetCode },
    { marketURL: url },
  );
  return url;
}

/** Fills in the Cardmarket link for every card printing that has none. */
export async function migrateMarketURLs(): Promise<void> {
  const editionRepo = AppDataSource.getRepository(CardEditions);
  const editions = await editionRepo.find({
    where: { marketURL: IsNull() },
  });

  console.log(`Processing ${editions.length} card editions...`);

  let updated = 0;
  for (const edition of editions) {
    if (!edition.cardNumber) continue;
    try {
      await editionRepo.update(
        { id: edition.id },
        { marketURL: buildMarketplaceUrl(edition.cardNumber) },
      );
      updated++;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`✗ Market URL for ${edition.cardNumber}: ${message}`);
    }
  }

  console.log(
    `=== Migration completed! === Updated: ${updated} of ${editions.length}`,
  );
}
