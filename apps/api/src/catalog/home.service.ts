import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import type { BookCondition } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ARRIVALS_MAX,
  doualaDay,
  HOME_STORES_MAX,
  SHELF_MAX,
  SHELF_PER_SHOP,
  WEEK_MIN_ARRIVALS,
  weekStart,
} from './home-week.js';
import type { HomeBookDto, HomeDto, HomeStoreDto } from './home.dto.js';
import { inStockCopyDetails, type InStockCopy, shopsInStock } from './in-stock-copies.js';
import { type BookCardRow, bookCards } from './book-cards.js';
import { workHead } from './works.js';
import type { PageLanguage, SearchItemDto } from './search.dto.js';
import { allowedPhotoUrl, copyPicture, stoppedByTimeout, toSearchCard } from './search.service.js';

/** Seconds the home's answer is reused, in this process and by every cache on the way. */
export const HOME_MAX_AGE_S = 60;

/**
 * Longest the home's statements may run before Postgres stops them (one transaction). The
 * route is public and unthrottled (its answer is reused for 60 s): this only bounds a
 * pathological plan, so it cannot hold a connection.
 */
export const HOME_STATEMENT_TIMEOUT_MS = 2_000;

/** How many used copies the example is picked from: the first whose photo may be shown wins. */
const EXAMPLE_CANDIDATES = 5;

/**
 * How many shelf candidates are read: the 6 books are picked from them in TypeScript, where
 * a photo the reader may not see (`allowedPhotoUrl`) loses its preference. Each shop has at
 * most 2 candidates ahead of the top-up rows, so 24 leaves room for every demotion.
 */
const SHELF_CANDIDATES = 24;

/** A shelf candidate: a book in stock, shown by one of its copies (`storeSlug`, `photoUrl`). */
export type ShelfRow = {
  bookSlug: string;
  title: string;
  author: string;
  storeSlug: string;
  photoUrl: string | null;
  /** In stock at more than one shop: a sign readers ask for it. */
  manyShops: boolean;
  /** Its place among its shop's candidates (1 = the shop's first): above 2, a top-up row. */
  inShop: number;
};

/**
 * The hero shelf from its candidates (already in the day's order): the books within their
 * shop's 2 first, then (only when other shops cannot fill it) the top-up rows; titles in
 * several shops first, then those whose photo the reader may see, then the day's turn.
 */
export function pickShelf(rows: ShelfRow[]): HomeBookDto[] {
  const rank = (row: ShelfRow) => [
    row.inShop <= SHELF_PER_SHOP ? 0 : 1,
    row.manyShops ? 0 : 1,
    allowedPhotoUrl(row.photoUrl) === null ? 1 : 0,
  ];
  return rows
    .map((row, turn) => ({ row, key: [...rank(row), turn] }))
    .sort((a, b) => {
      for (let i = 0; i < a.key.length; i++) if (a.key[i] !== b.key[i]) return a.key[i]! - b.key[i]!;
      return 0;
    })
    .slice(0, SHELF_MAX)
    .map(({ row }) => ({ slug: row.bookSlug, title: row.title, author: row.author }));
}

/** A copy in stock as the home reads it: what a listing card shows, and when it was published. */
export type CopyRow = InStockCopy & {
  condition: BookCondition;
  bookSlug: string;
  title: string;
  author: string;
};

export const toItem = (row: CopyRow): SearchItemDto => ({
  listingId: row.listingId,
  book: { slug: row.bookSlug, title: row.title, author: row.author },
  store: { slug: row.storeSlug, name: row.storeName, district: row.district },
  condition: row.condition,
  ...copyPicture(row),
  priceXaf: row.priceXaf,
});

/** The copies in stock (`stock`, from the seam) with their book's slug, title and author. */
export const COPIES_WITH_BOOKS = Prisma.sql`
  WITH stock AS (${inStockCopyDetails()})
  SELECT c.*, b."slug" AS "bookSlug", b."title", b."author"
  FROM stock c
  JOIN "Book" b ON b."id" = c."bookId"`;

/**
 * The public home's data (story 06-04): only copies in stock (rule P3), each naming its
 * own shop (rule P5), and shops counted from their copies in stock, all read through the
 * catalog's seam (in-stock-copies.ts). Nothing about the visitor. Four read-only
 * statements in one time-limited transaction, every value a bound parameter.
 */
@Injectable()
export class HomeService {
  /** Overridable by a test, to see a stopped home answer cleanly. */
  statementTimeoutMs = HOME_STATEMENT_TIMEOUT_MS;

  /** One answer per page language: two at most, the route validates it. */
  private memos = new Map<PageLanguage, { day: string; until: number; value: Promise<HomeDto> }>();

  constructor(private readonly prisma: PrismaService) {}

  /**
   * The home as the route serves it: computed at most once per 60 s and language in this
   * process (the same answer for everyone of a language), so a burst of visitors costs the database one read. A failed
   * read is not kept: the next call tries again. Kept for its Douala day only: the day's
   * rotation changes at midnight there, never 60 s later.
   */
  cached(now: number = Date.now(), lang: PageLanguage = 'fr'): Promise<HomeDto> {
    const day = doualaDay(new Date(now));
    const kept = this.memos.get(lang);
    if (kept && now < kept.until && kept.day === day) return kept.value;
    const value = this.home(new Date(now), lang);
    const memo = { day, until: now + HOME_MAX_AGE_S * 1000, value };
    this.memos.set(lang, memo);
    value.catch(() => {
      if (this.memos.get(lang) === memo) this.memos.delete(lang);
    });
    return value;
  }

  /**
   * The home at `now`. The shelf and the shops are a varied mix that turns each Douala day
   * (the human's choice of 30/11/2026): ordered within their priority by a hash of (day, id),
   * so the same all day, cacheable, and another the next day. The arrivals stay by date.
   */
  async home(now: Date = new Date(), lang: PageLanguage = 'fr'): Promise<HomeDto> {
    const day = doualaDay(now);
    let latest: BookCardRow[];
    let shelf: ShelfRow[];
    let examples: CopyRow[];
    let stores: HomeStoreDto[];
    try {
      // The limit and the four reads in one transaction (`SET LOCAL` lasts until its end), sent as a batch.
      [, latest, shelf, examples, stores] = await this.prisma.$transaction([
        this.prisma
          .$executeRaw`SELECT set_config('statement_timeout', ${String(this.statementTimeoutMs)}, true)`,
        this.latestPerBook(lang),
        this.shelfCandidates(day, lang),
        this.usedExamples(),
        this.storesOfTheDay(day),
      ]);
    } catch (error) {
      if (stoppedByTimeout(error))
        throw new ApiError(
          HttpStatus.SERVICE_UNAVAILABLE,
          'HOME_TOO_SLOW',
          'L’accueil a pris trop de temps à charger. Réessayez dans un instant.',
        );
      throw error;
    }
    const since = weekStart(now).getTime();
    // Newest first: this week's books (dated by their newest copy) are the head of the list.
    const week = latest.filter((row) => row.newestAt.getTime() >= since);
    const thisWeek = week.length >= WEEK_MIN_ARRIVALS;
    // A copy whose photo the reader will see first; otherwise the newest used copy.
    const example = examples.find((row) => allowedPhotoUrl(row.photoUrl) !== null) ?? examples[0];
    return {
      shelf: pickShelf(shelf),
      arrivals: {
        thisWeek,
        items: (thisWeek ? week : latest).map((row) => toSearchCard(row, lang)),
      },
      example: example ? toItem(example) : null,
      stores,
    };
  }

  /** The books in stock as cards (story 04-10), dated by their newest copy, the newest first (at most 12). */
  private latestPerBook(lang: PageLanguage) {
    return this.prisma.$queryRaw<BookCardRow[]>(bookCards(Prisma.sql`TRUE`, ARRIVALS_MAX, lang));
  }

  /**
   * The shelf's candidates, in the day's order: each book in stock once (the work, all its
   * printings: story 15-14), shown by one of its copies (one with a photo first, then the day's
   * turn); each shop's books ranked (books in several shops, then with a photo, then the day's
   * turn) so its 2 first come before any other row of it; then the same priorities across shops.
   * The order is the same in both languages: only the title and address read last, of the kept
   * rows, follow `lang`. Bounded: 24 rows.
   */
  private shelfCandidates(day: string, lang: PageLanguage) {
    const order = (prefix: 'p' | 'k') =>
      Prisma.raw(`(${prefix}."inShop" <= ${SHELF_PER_SHOP}) DESC, ${prefix}."manyShops" DESC, (${prefix}."photoUrl" IS NOT NULL) DESC, ${prefix}."turn"`);
    return this.prisma.$queryRaw<ShelfRow[]>(Prisma.sql`
      WITH stock AS (${inStockCopyDetails()}),
      copies AS MATERIALIZED (SELECT c.*, b."workId" FROM stock c JOIN "Book" b ON b."id" = c."bookId"),
      titles AS (
        SELECT "workId", COUNT(DISTINCT "storeSlug") > 1 AS "manyShops" FROM copies GROUP BY "workId"
      ),
      shown AS (
        SELECT DISTINCT ON (c."workId") c."workId", c."storeSlug", c."photoUrl"
        FROM copies c
        ORDER BY c."workId", (c."photoUrl" IS NOT NULL) DESC, md5(${day}::text || c."listingId"::text)
      ),
      ranked AS (
        SELECT s.*, t."manyShops", md5(${day}::text || s."workId"::text) AS "turn"
        FROM shown s JOIN titles t ON t."workId" = s."workId"
      ),
      placed AS (
        SELECT r.*, ROW_NUMBER() OVER (
          PARTITION BY r."storeSlug"
          ORDER BY r."manyShops" DESC, (r."photoUrl" IS NOT NULL) DESC, r."turn"
        )::int AS "inShop"
        FROM ranked r
      ),
      kept AS (SELECT p.* FROM placed p ORDER BY ${order('p')} LIMIT ${SHELF_CANDIDATES})
      SELECT b."slug" AS "bookSlug", b."title", b."author", k."storeSlug", k."photoUrl", k."manyShops", k."inShop"
      FROM kept k
      CROSS JOIN LATERAL (${workHead(Prisma.sql`k."workId"`, [lang])}) b
      ORDER BY ${order('k')}`);
  }

  /** A few used copies in stock, those with the seller's photo first, then the newest. */
  private usedExamples() {
    return this.prisma.$queryRaw<CopyRow[]>(Prisma.sql`
      SELECT * FROM (${COPIES_WITH_BOOKS}) copies
      WHERE copies."condition" <> 'NEW'
      ORDER BY (copies."photoUrl" IS NOT NULL) DESC, copies."createdAt" DESC, copies."listingId" DESC
      LIMIT ${EXAMPLE_CANDIDATES}`);
  }

  /**
   * Shops with copies in stock and how many (at most 6): the day's turn among all of them,
   * not always the biggest (choice of 30/11/2026).
   */
  private storesOfTheDay(day: string) {
    return this.prisma.$queryRaw<HomeStoreDto[]>(Prisma.sql`
      WITH shops AS (${shopsInStock()})
      SELECT "slug", "name", "district", "inStock"
      FROM shops
      ORDER BY md5(${day}::text || "storeId"::text), "storeId"
      LIMIT ${HOME_STORES_MAX}`);
  }
}
