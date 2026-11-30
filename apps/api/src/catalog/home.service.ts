import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import type { BookCondition } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ARRIVALS_MAX,
  HOME_STORES_MAX,
  SHELF_MAX,
  WEEK_MIN_ARRIVALS,
  weekStart,
} from './home-week.js';
import type { HomeDto, HomeStoreDto } from './home.dto.js';
import { inStockCopyDetails, type InStockCopy, shopsInStock } from './in-stock-copies.js';
import type { SearchItemDto } from './search.dto.js';
import { allowedPhotoUrl, stoppedByTimeout } from './search.service.js';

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

/** A copy in stock as the home reads it: what a listing card shows, and when it was published. */
type CopyRow = InStockCopy & {
  condition: BookCondition;
  bookSlug: string;
  title: string;
  author: string;
};

const toItem = (row: CopyRow): SearchItemDto => ({
  listingId: row.listingId,
  book: { slug: row.bookSlug, title: row.title, author: row.author },
  store: { slug: row.storeSlug, name: row.storeName, district: row.district },
  condition: row.condition,
  photoUrl: allowedPhotoUrl(row.photoUrl),
  priceXaf: row.priceXaf,
});

/** The copies in stock (`stock`, from the seam) with their book's slug, title and author. */
const COPIES_WITH_BOOKS = Prisma.sql`
  WITH stock AS (${inStockCopyDetails()})
  SELECT c.*, b."slug" AS "bookSlug", b."title", b."author"
  FROM stock c
  JOIN "Book" b ON b."id" = c."bookId"`;

/**
 * The public home's data (story 06-04): only copies in stock (rule P3), each naming its
 * own shop (rule P5), and shops counted from their copies in stock, all read through the
 * catalog's seam (in-stock-copies.ts). Nothing about the visitor. Three read-only
 * statements in one time-limited transaction, every value a bound parameter.
 */
@Injectable()
export class HomeService {
  /** Overridable by a test, to see a stopped home answer cleanly. */
  statementTimeoutMs = HOME_STATEMENT_TIMEOUT_MS;

  private memo: { until: number; value: Promise<HomeDto> } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  /**
   * The home as the route serves it: computed at most once per 60 s in this process (the
   * same answer for everyone), so a burst of visitors costs the database one read. A failed
   * read is not kept: the next call tries again.
   */
  cached(now: number = Date.now()): Promise<HomeDto> {
    if (this.memo && now < this.memo.until) return this.memo.value;
    const value = this.home(new Date(now));
    const memo = { until: now + HOME_MAX_AGE_S * 1000, value };
    this.memo = memo;
    value.catch(() => {
      if (this.memo === memo) this.memo = null;
    });
    return value;
  }

  async home(now: Date = new Date()): Promise<HomeDto> {
    let latest: CopyRow[];
    let examples: CopyRow[];
    let stores: HomeStoreDto[];
    try {
      // The limit and the three reads in one transaction (`SET LOCAL` lasts until its end), sent as a batch.
      [, latest, examples, stores] = await this.prisma.$transaction([
        this.prisma
          .$executeRaw`SELECT set_config('statement_timeout', ${String(this.statementTimeoutMs)}, true)`,
        this.latestPerBook(),
        this.usedExamples(),
        this.storesInStock(),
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
    // Newest first: this week's copies are the head of the list.
    const week = latest.filter((row) => row.createdAt.getTime() >= since);
    const thisWeek = week.length >= WEEK_MIN_ARRIVALS;
    // A copy whose photo the reader will see first; otherwise the newest used copy.
    const example = examples.find((row) => allowedPhotoUrl(row.photoUrl) !== null) ?? examples[0];
    return {
      shelf: latest
        .slice(0, SHELF_MAX)
        .map(({ bookSlug, title, author }) => ({ slug: bookSlug, title, author })),
      arrivals: {
        thisWeek,
        items: (thisWeek ? week : latest).map(toItem),
      },
      example: example ? toItem(example) : null,
      stores,
    };
  }

  /** Each book's newest copy in stock, the newest books first (one per book, at most 12). */
  private latestPerBook() {
    return this.prisma.$queryRaw<CopyRow[]>(Prisma.sql`
      SELECT * FROM (
        SELECT DISTINCT ON (copies."bookId") copies.*
        FROM (${COPIES_WITH_BOOKS}) copies
        ORDER BY copies."bookId", copies."createdAt" DESC, copies."listingId" DESC
      ) newest
      ORDER BY "createdAt" DESC, "listingId" DESC
      LIMIT ${ARRIVALS_MAX}`);
  }

  /** A few used copies in stock, those with the seller's photo first, then the newest. */
  private usedExamples() {
    return this.prisma.$queryRaw<CopyRow[]>(Prisma.sql`
      SELECT * FROM (${COPIES_WITH_BOOKS}) copies
      WHERE copies."condition" <> 'NEW'
      ORDER BY (copies."photoUrl" IS NOT NULL) DESC, copies."createdAt" DESC, copies."listingId" DESC
      LIMIT ${EXAMPLE_CANDIDATES}`);
  }

  /** Shops with copies in stock and how many, most first (at most 6). */
  private storesInStock() {
    return this.prisma.$queryRaw<HomeStoreDto[]>(Prisma.sql`
      WITH shops AS (${shopsInStock()})
      SELECT "slug", "name", "district", "inStock"
      FROM shops
      ORDER BY "inStock" DESC, "name", "storeId"
      LIMIT ${HOME_STORES_MAX}`);
  }
}
