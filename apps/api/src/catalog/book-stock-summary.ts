import { Prisma } from '../generated/prisma/client.js';

/*
 * Story 05-06: the search's per-book stock summary, read here, written nowhere in TypeScript.
 *
 * `BookStockSummary` (one row per book) and `BookOfferSummary` (one per book, shop and condition)
 * hold the public copies in stock, the rule of `IN_STOCK` + `approvedShop()` (in-stock-copies.ts).
 * Their only writer is the database: `public.binah_refresh_book_stock`, called by the triggers
 * `Listing_stock_summary_*`, `Store_stock_summary` and `Book_stock_summary` (migration
 * 20261207130000_book_stock_summary) in the transaction of every write of "Listing", "Store" or
 * "Book" that changes what they hold. The rule
 * is therefore written twice, there in SQL and in in-stock-copies.ts: the equivalence test of
 * search.e2e-spec.ts (« no-word searches answer the same from the summary ») and
 * book-stock-summary.e2e-spec.ts fail when they drift. No source writes them
 * (summary-writes.spec.ts).
 *
 * Bits (`conditionBits`, `cityBits`, `shopConditionBits`, the elements of `conditionsByCity`,
 * `enumBit`): a value's position in its enum, minus 1; `conditionsByCity`'s element i is the city
 * of enum position i. The enums "BookCondition" and "City" are append-only: a value added BEFORE
 * another shifts every stored bit, and that migration must rebuild the summary
 * (book-stock-summary.e2e-spec.ts pins the order).
 *
 * The search reads them only for a search with no words, no price range and no shop
 * (`SearchService.search`): what a no-word search groups per book is already grouped here. Each row
 * carries its book's `rayon` and `language` (kept by the trigger `Book_stock_summary`), so none of
 * these reads joins "Book": on 20 000 books the two joins were 25 ms of a 66 ms search.
 *
 * Each fragment reads one table under the alias its doc names, and takes the caller's conditions
 * on that table's own columns (unqualified): every value a bound parameter.
 */

/**
 * The mask of `value`'s bit in a summary's bit set: its position in the enum `type`, minus 1 (the
 * migration's bits: stable, Postgres appends new values). A scalar subquery, evaluated once per
 * statement; the value is a bound parameter.
 */
export function enumBit(type: 'BookCondition' | 'City', value: string): Prisma.Sql {
  return Prisma.sql`(1 << (${enumPosition(type, value)} - 1))`;
}

/** `value`'s position in the enum `type` (from 1): its element of `conditionsByCity`. Evaluated once per statement. */
export function enumPosition(type: 'BookCondition' | 'City', value: string): Prisma.Sql {
  return Prisma.sql`(SELECT array_position(enum_range(NULL::${Prisma.raw(`"${type}"`)})::text[], ${value}::text))`;
}

/** The bits of the conditions `values`, OR-ed (0 for none). Evaluated once per statement. */
export function conditionMask(values: readonly string[]): Prisma.Sql {
  return Prisma.sql`(SELECT COALESCE(bit_or(1 << (array_position(enum_range(NULL::"BookCondition"), c) - 1)), 0) FROM unnest(${[...values]}::"BookCondition"[]) c)`;
}

/** A `BookOfferSummary` row's own condition bit: a comparison of the enum per value, no cast per row. */
export function rowConditionBit(conditions: readonly string[]): Prisma.Sql {
  const cases = conditions.map((value) => Prisma.sql`WHEN ${value}::"BookCondition" THEN ${enumBit('BookCondition', value)}`);
  return Prisma.sql`CASE "condition" ${Prisma.join(cases, ' ')} END`;
}

/**
 * The (book, shop) pairs of `BookOfferSummary` counted per shop, one row per shop holding any copy
 * in stock: `storeId`, `count` (its books with a row passing `kept`) and `kept` (whether any does).
 * A pair counts once: on its row of the lowest condition among those `conditions` keeps
 * (`shopConditionBits`, the pair's conditions, on every row of it), so no grouping per (book, shop)
 * (20 000 books: 11 ms to 3). `conditions` null: every condition.
 */
export function shopsOfOffers(kept: Prisma.Sql, conditions: readonly string[] | null, allConditions: readonly string[]): Prisma.Sql {
  const pair = conditions === null ? Prisma.sql`"shopConditionBits"` : Prisma.sql`("shopConditionBits" & ${conditionMask(conditions)})`;
  return Prisma.sql`
    SELECT "storeId", count(*) FILTER (WHERE ${kept} AND (${pair} & -${pair}) = ${rowConditionBit(allConditions)})::int AS "count", bool_or(${kept}) AS "kept"
    FROM "BookOfferSummary"
    GROUP BY "storeId"`;
}

/**
 * The books of `BookStockSummary` grouped on what the facets read: `rayon`, `language`,
 * `conditionBits`, `cityBits` and `conditionsByCity` (a few hundred groups, not one per book), with
 * `books` (how many) and, over the books `kept` (a condition on the group's columns), `minPriceXaf`
 * and `maxPriceXaf`. The caller derives each group's facet columns from these.
 */
export function stockGroups(kept: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT "rayon", "language", "conditionBits", "cityBits", "conditionsByCity", count(*) AS "books",
           min("minPriceXaf") FILTER (WHERE ${kept}) AS "minPriceXaf", max("maxPriceXaf") FILTER (WHERE ${kept}) AS "maxPriceXaf"
    FROM "BookStockSummary"
    GROUP BY "rayon", "language", "conditionBits", "cityBits", "conditionsByCity"`;
}

/** The books of `BookStockSummary` passing `kept`: `bookId`, `minPriceXaf`, `newestAt`. */
export function keptBooks(kept: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT "bookId", "minPriceXaf", "newestAt"
    FROM "BookStockSummary"
    WHERE ${kept}`;
}

/**
 * The books with a `BookOfferSummary` row passing `kept`, over those rows: `bookId`, `minPriceXaf`,
 * `maxPriceXaf` and `newestAt`. Only the kept rows are grouped.
 */
export function keptOffers(kept: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT "bookId", min("minPriceXaf") AS "minPriceXaf", max("maxPriceXaf") AS "maxPriceXaf", max("newestAt") AS "newestAt"
    FROM "BookOfferSummary"
    WHERE ${kept}
    GROUP BY "bookId"`;
}

/**
 * The `BookOfferSummary` rows of the books of the CTE `page` passing `kept`: `bookId`, `storeId`,
 * `minPriceXaf`, and the row's cover copy, `coverListingId` and `coverCreatedAt`.
 */
export function pageOffers(kept: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT "bookId", "storeId", "minPriceXaf", "coverListingId", "coverCreatedAt"
    FROM "BookOfferSummary"
    WHERE "bookId" IN (SELECT "bookId" FROM page) AND ${kept}`;
}

/** The summary row of each book of the CTE `page` (`bookId`): its `shopsCount` and its cover, `listingId`. */
export function pageSummaries(): Prisma.Sql {
  return Prisma.sql`
    SELECT s."bookId", s."shopsCount", s."coverListingId" AS "listingId"
    FROM "BookStockSummary" s
    WHERE s."bookId" IN (SELECT "bookId" FROM page)`;
}
