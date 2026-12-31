import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { BookCondition } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { copiesWithStock, type CopyFacts, copyFacts, type CopyWithStock, cte, ordersPausedUntil, shopInStockIds } from './in-stock-copies.js';
import type { ListingCopyDto } from './catalog-copies.dto.js';
import { allowedPhotoUrl, copyPicture } from './search.service.js';

/** What a cart and an order read of a copy (story 07-01): `CopyFacts` with its edition as one label. */
export type CopyFact = Omit<CopyFacts, 'publisher' | 'format' | 'publishedYear' | 'condition' | 'photoIsCover'> & {
  condition: BookCondition;
  /** « Présence Africaine · poche · 1971 »: what the edition has, or null when it has nothing. */
  editionLabel: string | null;
};

/** The formats as the book page writes them (fr.json `catalogEditions.formats`). */
const FORMAT_WORDS: Record<string, string> = { BROCHE: 'broché', POCHE: 'poche', RELIE: 'relié' };

/** An edition's label, for an order's snapshot: publisher, format, year, what it has. */
export function editionLabel(edition: { publisher: string | null; format: string | null; publishedYear: number | null }): string | null {
  const parts = [edition.publisher, edition.format ? (FORMAT_WORDS[edition.format] ?? null) : null, edition.publishedYear?.toString() ?? null];
  const label = parts.filter((part): part is string => Boolean(part)).join(' · ');
  return label === '' ? null : label;
}

type CopyRow = CopyWithStock & { condition: BookCondition; bookSlug: string; title: string; author: string; language: string | null };

/**
 * What the catalog lets another module read of its copies (epic 06's `## Boundaries`: the
 * shelf reads copies only through this service, never the catalog's tables). Read-only.
 */
@Injectable()
export class CatalogCopiesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The copies of `listingIds` that exist, in the order given (an unknown or deleted one is
   * left out, and so is a draft), each naming its own
   * shop (rule P5), sold out or not; a copy of a shop not approved is listed with no shop and not
   * in stock (story 03-01). One statement; every id
   * is a bound parameter. Ids are matched without regard to case (Postgres answers in lower case).
   * Read through `db`, the caller's transaction when it has one (the connected home's bounded block).
   */
  async copies(listingIds: readonly string[], db: Prisma.TransactionClient = this.prisma): Promise<ListingCopyDto[]> {
    if (listingIds.length === 0) return [];
    listingIds = listingIds.map((id) => id.toLowerCase());
    const rows = await db.$queryRaw<CopyRow[]>(Prisma.sql`
      WITH wanted AS (SELECT unnest(${[...listingIds]}::uuid[]) AS "listingId"),
           copies AS (${copiesWithStock(cte('wanted'))})
      SELECT c.*, b."slug" AS "bookSlug", b."title", b."author", b."language"
      FROM copies c
      JOIN "Book" b ON b."id" = c."bookId"`);
    const byId = new Map(rows.map((row) => [row.listingId, row]));
    return listingIds.flatMap((id) => {
      const row = byId.get(id);
      return row ? [toCopy(row)] : [];
    });
  }

  /**
   * The facts of the copies `listingIds` (story 07-01: a reader's cart and order), in the order
   * given, an unknown copy or a draft left out. Read through `db`, the caller's transaction when
   * it has one (the order copies them into its snapshot under its locks). One statement.
   */
  async facts(listingIds: readonly string[], db: Prisma.TransactionClient = this.prisma): Promise<CopyFact[]> {
    if (listingIds.length === 0) return [];
    const ids = listingIds.map((id) => id.toLowerCase());
    const rows = await db.$queryRaw<CopyFacts[]>(Prisma.sql`
      WITH wanted AS (SELECT unnest(${ids}::uuid[]) AS "listingId")
      ${copyFacts(cte('wanted'))}`);
    const byId = new Map(rows.map((row) => [row.listingId, row]));
    return ids.flatMap((id) => {
      const row = byId.get(id);
      if (!row) return [];
      const { publisher, format, publishedYear, condition, photoUrl, photoIsCover: _isCover, ...rest } = row;
      return [{ ...rest, condition: condition as BookCondition, photoUrl: allowedPhotoUrl(photoUrl), editionLabel: editionLabel({ publisher, format, publishedYear }) }];
    });
  }

  /**
   * « Aussi chez Page 237 » (story 07-02): at most `limit` copies in stock of the approved shop
   * `storeId`, none of `exclude` (the cart's lines), cheapest first then the newest, as a list
   * shows them. A shop not approved has none. Two statements: the ids, then `copies`.
   */
  async shopSuggestions(storeId: string, exclude: readonly string[], limit: number): Promise<ListingCopyDto[]> {
    const rows = await this.prisma.$queryRaw<{ listingId: string }[]>(shopInStockIds(storeId, exclude.map((id) => id.toLowerCase()), limit));
    return this.copies(rows.map((row) => row.listingId));
  }

  /**
   * The last day of the pause of orders covering `now` at the shop `storeId`, or null (story
   * 07-03): read from `shops` through this seam, for the reader's cart.
   */
  pausedUntil(storeId: string, now: Date = new Date()): Promise<string | null> {
    return ordersPausedUntil(this.prisma, storeId, now);
  }

  /**
   * Whether `listingId` is a copy a reader may reach: it exists, in stock or sold out, and its
   * shop is approved (story 03-01). A copy of a shop not approved answers as an unknown one, as on
   * the book page. So does a copy its
   * seller withdrew (story 04-06, decided by the implementer: a withdrawn copy is in no reader
   * answer, so it is not newly kept; a reader who kept it before still sees it « Plus disponible »).
   */
  async isReachable(listingId: string): Promise<boolean> {
    const [copy] = await this.copies([listingId]);
    return copy !== undefined && copy.store !== null && !copy.withdrawn;
  }
}

const toCopy = (row: CopyRow): ListingCopyDto => ({
  listingId: row.listingId,
  book: { slug: row.bookSlug, title: row.title, author: row.author },
  // The three are null together: the shop is not approved (copiesWithStock).
  store: row.storeSlug === null ? null : { slug: row.storeSlug, name: row.storeName!, district: row.district! },
  condition: row.condition,
  ...copyPicture(row),
  priceXaf: row.priceXaf,
  inStock: row.inStock,
  withdrawn: row.withdrawn,
  language: row.language,
});
