import { Prisma } from '../generated/prisma/client.js';

/*
 * Story 05-06: the search's per-book stock summary, read here, written nowhere in TypeScript.
 *
 * `BookStockSummary` (one row per book) and `BookOfferSummary` (one per book, shop and condition)
 * hold the public copies in stock, the rule of `IN_STOCK` + `approvedShop()` (in-stock-copies.ts).
 * Their only writer is the database: `public.binah_refresh_book_stock`, called by the triggers
 * `Listing_stock_summary_*` and `Store_stock_summary` (migration 20261207130000_book_stock_summary)
 * in the transaction of every write of "Listing" or "Store" that changes what they hold. The rule
 * is therefore written twice, there in SQL and in in-stock-copies.ts: the equivalence test of
 * search.e2e-spec.ts (« no-word searches answer the same from the summary ») and
 * book-stock-summary.e2e-spec.ts fail when they drift. No source writes them
 * (summary-writes.spec.ts).
 *
 * Bits (`conditionBits`, `cityBits`, `enumBit`): a value's position in its enum, minus 1. The
 * enums "BookCondition" and "City" are append-only: a value added BEFORE another shifts every
 * stored bit, and that migration must rebuild the summary (book-stock-summary.e2e-spec.ts pins
 * the order).
 *
 * The search reads them only for a search with no words, no price range and no shop
 * (`SearchService.search`): what a no-word search groups per book is already grouped here.
 */

/**
 * The mask of `value`'s bit in a summary's bit set: its position in the enum `type`, minus 1 (the
 * migration's bits: stable, Postgres appends new values). A scalar subquery, evaluated once per
 * statement; the value is a bound parameter.
 */
export function enumBit(type: 'BookCondition' | 'City', value: string): Prisma.Sql {
  return Prisma.sql`(1 << ((SELECT array_position(enum_range(NULL::${Prisma.raw(`"${type}"`)})::text[], ${value}::text)) - 1))`;
}

/**
 * Every book in stock with its summary and the book's own columns the filters read: `bookId`,
 * `rayon` (the enum), `language`, `minPriceXaf`, `maxPriceXaf`, `newestAt`, `shopsCount`, and the
 * conditions and cities present as the summary's bit sets (`conditionBits`, `cityBits`: a value's
 * bit is `enumBit`'s, not its place in `CONDITIONS` or `CITIES`). Read from `BookStockSummary` ⋈ `Book`.
 */
export function bookSummaries(): Prisma.Sql {
  return Prisma.sql`
    SELECT s."bookId", b."rayon", b."language", s."minPriceXaf", s."maxPriceXaf", s."newestAt", s."shopsCount",
           s."conditionBits", s."cityBits"
    FROM "BookStockSummary" s
    JOIN "Book" b ON b."id" = s."bookId"`;
}

/**
 * Every (book, shop, condition) in stock with its summary, under the columns a search's `copies`
 * carry (`bookCtes` reads them): `bookId`, `storeId`, `condition`, `city` (as text), `rank` 0 and
 * `score` 0 (no words), the book's `rayon` and `language`, `minPriceXaf`, `maxPriceXaf`, `newestAt`,
 * and the group's cover copy, `coverListingId` and `coverCreatedAt`. Read from `BookOfferSummary` ⋈ `Book`.
 */
export function offerSummaries(): Prisma.Sql {
  return Prisma.sql`
    SELECT o."bookId", o."storeId", o."condition", o."city"::text AS "city", 0 AS "rank", 0::float8 AS "score",
           b."rayon", b."language", o."minPriceXaf", o."maxPriceXaf", o."newestAt", o."coverListingId", o."coverCreatedAt"
    FROM "BookOfferSummary" o
    JOIN "Book" b ON b."id" = o."bookId"`;
}

/**
 * The (book, shop) pairs in stock, one row each, with `kept`: whether the book passes `filter` (a
 * condition on the book's own `rayon` and `language`, unqualified). Read from `BookOfferSummary` ⋈
 * `Book`, deduplicated by hashing: a join on a materialised CTE of every book was misestimated
 * (a merge join, 18 ms of 56 on 20 000 books).
 */
export function shopsOfBooks(filter: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT DISTINCT o."bookId", o."storeId", (${filter}) AS "kept"
    FROM "BookOfferSummary" o
    JOIN "Book" b ON b."id" = o."bookId"`;
}

/** The summary row of each book of the CTE `page` (`bookId`): its `shopsCount` and its cover, `listingId`. */
export function pageSummaries(): Prisma.Sql {
  return Prisma.sql`
    SELECT s."bookId", s."shopsCount", s."coverListingId" AS "listingId"
    FROM "BookStockSummary" s
    WHERE s."bookId" IN (SELECT "bookId" FROM page)`;
}
