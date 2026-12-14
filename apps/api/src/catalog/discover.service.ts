import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type BookCardRow, bookCards } from './book-cards.js';
import { BUYERS_WINDOW_DAYS, type DiscoverRow, MUCH_ASKED_BUYERS, POPULAR_MAX, RAYON_SHELF_MAX, type RankedBook, rankDiscover } from './discover-rank.js';
import type { DiscoverBookDto, DiscoverDto } from './discover.dto.js';
import { HOME_STATEMENT_TIMEOUT_MS } from './home.service.js';
import { EVER_PUBLISHED_IN_APPROVED_SHOP, inStockCopyRows } from './in-stock-copies.js';
import { RecentSales } from './recent-sales.js';
import { stoppedByTimeout, toCard } from './search.service.js';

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

  private memo: { until: number; value: Promise<DiscoverDto> } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sales: RecentSales,
  ) {}

  /** Computed at most once per 60 s in this process; a failed read is not kept. */
  cached(now: number = Date.now()): Promise<DiscoverDto> {
    if (this.memo && now < this.memo.until) return this.memo.value;
    const value = this.discover(new Date(now));
    const memo = { until: now + DISCOVER_MAX_AGE_S * 1000, value };
    this.memo = memo;
    value.catch(() => {
      if (this.memo === memo) this.memo = null;
    });
    return value;
  }

  /**
   * The shelves at `now`. `books` keeps candidate books by their `Book` row (`b`), as `bookCards`
   * does: `TRUE` for the route; a test narrows it to its own books, the seed's catalogue aside.
   */
  async discover(now: Date = new Date(), books: Prisma.Sql = Prisma.sql`TRUE`): Promise<DiscoverDto> {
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
    const ids = [...new Set([...popular, ...rayons.flatMap((shelf) => shelf.books)].map((book) => book.bookId))];
    const cards = await this.cards(ids);
    const card = (book: RankedBook): DiscoverBookDto[] => {
      const row = cards.get(book.bookId);
      // A book sold out between the two reads has no card: it leaves the shelf, never a hole.
      return row ? [{ ...toCard(row), badge: book.badge }] : [];
    };
    return {
      popular: popular.flatMap(card),
      rayons: rayons.map((shelf) => ({ rayon: shelf.rayon, books: shelf.books.flatMap(card) })).filter((shelf) => shelf.books.length > 0),
    };
  }

  /** The cards of the kept books (picture, lowest price, shops), in one bounded read. */
  private async cards(ids: string[]): Promise<Map<string, BookCardRow>> {
    if (ids.length === 0) return new Map();
    let rows: BookCardRow[];
    try {
      [, rows] = await this.prisma.$transaction([
        this.prisma.$executeRaw`SELECT set_config('statement_timeout', ${String(this.statementTimeoutMs)}, true)`,
        this.prisma.$queryRaw<BookCardRow[]>(bookCards(Prisma.sql`b."id" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})`, ids.length)),
      ]);
    } catch (error) {
      throw this.tooSlowOr(error);
    }
    return new Map(rows.map((row) => [row.bookId, row]));
  }

  /**
   * Each candidate book in stock and its signals: the 12 first by the popular order and the 6
   * first of each rayon (the same orders as `rankDiscover`, which decides), so the read stays
   * bounded whatever the catalogue's size.
   */
  private signalsSql(sales: Prisma.Sql, books: Prisma.Sql): Prisma.Sql {
    // Fewer than MUCH_ASKED_BUYERS buyers count as none: a single sale never moves a book up, so
    // the shelf never tells that one person bought it.
    const sold = Prisma.sql`SELECT l."bookId", count(DISTINCT s."buyer")::int AS "buyers"
      FROM (${sales}) AS s
      JOIN "Listing" l ON l."id" = s."listingId"
      GROUP BY l."bookId"
      HAVING count(DISTINCT s."buyer") >= ${MUCH_ASKED_BUYERS}`;
    return Prisma.sql`
      WITH stock AS (${inStockCopyRows()}),
      shops AS (SELECT "bookId", count(DISTINCT "storeId")::int AS "shopsCount" FROM stock GROUP BY "bookId"),
      first AS (
        SELECT l."bookId", min(l."publishedAt") AS "firstAt"
        FROM "Listing" l
        WHERE ${EVER_PUBLISHED_IN_APPROVED_SHOP} AND l."bookId" IN (SELECT "bookId" FROM shops)
        GROUP BY l."bookId"
      ),
      sold AS (${sold}),
      signals AS (
        SELECT sh."bookId", b."slug", b."rayon", COALESCE(so."buyers", 0)::int AS "buyers", sh."shopsCount", f."firstAt"
        FROM shops sh
        JOIN "Book" b ON b."id" = sh."bookId" AND ${books}
        JOIN first f ON f."bookId" = sh."bookId"
        LEFT JOIN sold so ON so."bookId" = sh."bookId"
      ),
      ranked AS (
        SELECT s.*,
          ROW_NUMBER() OVER (ORDER BY s."buyers" DESC, s."shopsCount" DESC, s."firstAt" DESC, s."slug" COLLATE "C") AS "popularRank",
          ROW_NUMBER() OVER (PARTITION BY s."rayon" ORDER BY s."shopsCount" DESC, s."firstAt" DESC, s."slug" COLLATE "C") AS "rayonRank"
        FROM signals s
      )
      SELECT "bookId", "slug", "rayon", "buyers", "shopsCount", "firstAt"
      FROM ranked
      WHERE "popularRank" <= ${POPULAR_MAX} OR "rayonRank" <= ${RAYON_SHELF_MAX}`;
  }

  private tooSlowOr(error: unknown): unknown {
    return stoppedByTimeout(error)
      ? new ApiError(HttpStatus.SERVICE_UNAVAILABLE, 'DISCOVER_TOO_SLOW', 'Les rayons ont pris trop de temps à charger. Réessayez dans un instant.')
      : error;
  }
}
