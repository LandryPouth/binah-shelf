import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type BookCardRow, bookCards } from './book-cards.js';
import { BUYERS_WINDOW_DAYS, type DiscoverRow, MUCH_ASKED_BUYERS, POPULAR_MAX, RAYON_SHELF_MAX, type RankedBook, rankDiscover } from './discover-rank.js';
import type { DiscoverBookDto, DiscoverDto } from './discover.dto.js';
import { HOME_STATEMENT_TIMEOUT_MS } from './home.service.js';
import { EVER_PUBLISHED_IN_APPROVED_SHOP } from './in-stock-copies.js';
import { RecentSales } from './recent-sales.js';
import type { PageLanguage } from './search.dto.js';
import { stoppedByTimeout, toSearchCard } from './search.service.js';

/** Seconds the shelves are reused, in this process and by every cache on the way (as the home). */
export const DISCOVER_MAX_AGE_S = 60;

/**
 * The idle search page's shelves (story 16-03): « Les plus demandés » and one shelf per rayon,
 * from the books in stock in approved shops (read through the catalog's seam) and the distinct
 * buyers of paid orders over 30 days (`orders`' SQL fragment, registered in `RecentSales`), all
 * in one time-limited read. Counts only, from 2 buyers: no buyer, order or shop detail leaves the
 * database.
 */
@Injectable()
export class DiscoverService {
  /** Overridable by a test, to see a stopped answer cleanly. */
  statementTimeoutMs = HOME_STATEMENT_TIMEOUT_MS;

  /** One answer per page language: two at most, the route validates it. */
  private memos = new Map<PageLanguage, { until: number; value: Promise<DiscoverDto> }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly sales: RecentSales,
  ) {}

  /** Computed at most once per 60 s and language in this process; a failed read is not kept. */
  cached(now: number = Date.now(), lang: PageLanguage = 'fr'): Promise<DiscoverDto> {
    const kept = this.memos.get(lang);
    if (kept && now < kept.until) return kept.value;
    const value = this.discover(new Date(now), Prisma.sql`TRUE`, lang);
    const memo = { until: now + DISCOVER_MAX_AGE_S * 1000, value };
    this.memos.set(lang, memo);
    value.catch(() => {
      if (this.memos.get(lang) === memo) this.memos.delete(lang);
    });
    return value;
  }

  /**
   * The shelves at `now`, titled in `lang`. A book is the work (story 15-14). `books` keeps
   * candidate books by the `Book` row of their oldest printing (`b`): `TRUE` for the route; a test
   * narrows it to its own books, the seed's catalogue aside.
   */
  async discover(now: Date = new Date(), books: Prisma.Sql = Prisma.sql`TRUE`, lang: PageLanguage = 'fr'): Promise<DiscoverDto> {
    const since = new Date(now.getTime() - BUYERS_WINDOW_DAYS * 86_400_000);
    let signals: DiscoverRow[];
    try {
      [, signals] = await this.prisma.$transaction([
        this.prisma.$executeRaw`SELECT set_config('statement_timeout', ${String(this.statementTimeoutMs)}, true)`,
        this.prisma.$queryRaw<DiscoverRow[]>(this.signalsSql(this.sales.sql(since), books)),
      ]);
    } catch (error) {
      throw this.tooSlowOr(error);
    }
    const { popular, rayons } = rankDiscover(signals, now);
    const ids = [...new Set([...popular, ...rayons.flatMap((shelf) => shelf.books)].map((book) => book.workId))];
    const cards = await this.cards(ids, lang);
    const card = (book: RankedBook): DiscoverBookDto[] => {
      const row = cards.get(book.workId);
      // A book sold out, or joined to another, between the two reads has no card: it leaves the shelf, never a hole.
      return row ? [{ ...toSearchCard(row, lang), badge: book.badge }] : [];
    };
    return {
      popular: popular.flatMap(card),
      rayons: rayons.map((shelf) => ({ rayon: shelf.rayon, books: shelf.books.flatMap(card) })).filter((shelf) => shelf.books.length > 0),
    };
  }

  /** The cards of the kept books (picture, lowest price, shops), in one bounded read. */
  private async cards(ids: string[], lang: PageLanguage): Promise<Map<string, BookCardRow>> {
    if (ids.length === 0) return new Map();
    let rows: BookCardRow[];
    try {
      [, rows] = await this.prisma.$transaction([
        this.prisma.$executeRaw`SELECT set_config('statement_timeout', ${String(this.statementTimeoutMs)}, true)`,
        this.prisma.$queryRaw<BookCardRow[]>(bookCards(Prisma.sql`s."workId" = ANY(${ids}::uuid[])`, ids.length, lang)),
      ]);
    } catch (error) {
      throw this.tooSlowOr(error);
    }
    return new Map(rows.map((row) => [row.workId, row]));
  }

  /**
   * Each candidate book in stock (a work: story 15-14) and its signals: the 12 first by the popular
   * order and the 6 first of each rayon (the same orders as `rankDiscover`, which decides), so the
   * read stays bounded whatever the catalogue's size. Shops and rayon are the stock summary's; the
   * buyers and the first copy ever published count every printing; ties break on the oldest
   * printing's slug, the same in every language.
   */
  private signalsSql(sales: Prisma.Sql, books: Prisma.Sql): Prisma.Sql {
    // Fewer than MUCH_ASKED_BUYERS buyers count as none: a single sale never moves a book up, so
    // the shelf never tells that one person bought it.
    const sold = Prisma.sql`SELECT p."workId", count(DISTINCT s."buyer")::int AS "buyers"
      FROM (${sales}) AS s
      JOIN "Listing" l ON l."id" = s."listingId"
      JOIN "Book" p ON p."id" = l."bookId"
      GROUP BY p."workId"
      HAVING count(DISTINCT s."buyer") >= ${MUCH_ASKED_BUYERS}`;
    return Prisma.sql`
      WITH shops AS (SELECT "workId", "shopsCount", "rayon" FROM "WorkStockSummary" WHERE "scope" = '*'),
      first AS (
        SELECT p."workId", min(l."publishedAt") AS "firstAt"
        FROM "Book" p
        JOIN "Listing" l ON l."bookId" = p."id" AND ${EVER_PUBLISHED_IN_APPROVED_SHOP}
        WHERE p."workId" IN (SELECT "workId" FROM shops)
        GROUP BY p."workId"
      ),
      sold AS (${sold}),
      signals AS (
        SELECT sh."workId", b."slug", sh."rayon", COALESCE(so."buyers", 0)::int AS "buyers", sh."shopsCount", f."firstAt"
        FROM shops sh
        JOIN "Book" b ON b."id" = sh."workId" AND ${books}
        JOIN first f ON f."workId" = sh."workId"
        LEFT JOIN sold so ON so."workId" = sh."workId"
      ),
      ranked AS (
        SELECT s.*,
          ROW_NUMBER() OVER (ORDER BY s."buyers" DESC, s."shopsCount" DESC, s."firstAt" DESC, s."slug" COLLATE "C") AS "popularRank",
          ROW_NUMBER() OVER (PARTITION BY s."rayon" ORDER BY s."shopsCount" DESC, s."firstAt" DESC, s."slug" COLLATE "C") AS "rayonRank"
        FROM signals s
      )
      SELECT "workId", "slug", "rayon", "buyers", "shopsCount", "firstAt"
      FROM ranked
      WHERE "popularRank" <= ${POPULAR_MAX} OR "rayonRank" <= ${RAYON_SHELF_MAX}`;
  }

  private tooSlowOr(error: unknown): unknown {
    return stoppedByTimeout(error)
      ? new ApiError(HttpStatus.SERVICE_UNAVAILABLE, 'DISCOVER_TOO_SLOW', 'Les rayons ont pris trop de temps à charger. Réessayez dans un instant.')
      : error;
  }
}
