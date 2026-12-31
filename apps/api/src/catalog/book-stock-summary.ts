import { Prisma } from '../generated/prisma/client.js';

/*
 * Story 05-06: the search's stock summary, read here, written nowhere in TypeScript. Since story
 * 15-11 the search reads it per work (one book, all its printings): `WorkStockSummary` (one row per
 * work and scope) and `WorkOfferSummary` (one per work, scope, shop and condition), where `scope`
 * is '*' (every copy of the work) or a language (the copies of the printings in it). They are
 * rolled up from `BookOfferSummary` (per printing), which holds the public copies in stock, the
 * rule of `IN_STOCK` + `approvedShop()` (in-stock-copies.ts).
 * Their only writer is the database: `public.binah_refresh_book_stock` and
 * `public.binah_refresh_work_stock`, called by the triggers `Listing_stock_summary_*`,
 * `Store_stock_summary` and `Book_stock_summary*` (migrations 20261207130000_book_stock_summary and
 * 20261230120000_one_book_one_result) in the transaction of every write of "Listing", "Store" or
 * "Book" that changes what they hold. The rule
 * is therefore written twice, there in SQL and in in-stock-copies.ts: the equivalence test of
 * search.e2e-spec.ts (« no-word searches answer the same from the summary ») and
 * book-stock-summary.e2e-spec.ts fail when they drift. No source writes them
 * (summary-writes.spec.ts).
 *
 * Bits (`conditionBits`, `cityBits`, `shopConditionBits`, the elements of `conditionsByCity`,
 * `enumBit`): a value's position in its enum, minus 1; `conditionsByCity`'s element i is the city
 * of enum position i. The enums "BookCondition" and "City" are append-only: a value added BEFORE
 * another shifts every stored bit, and that migration must rebuild the summaries
 * (book-stock-summary.e2e-spec.ts pins the order).
 *
 * The search reads them only for a search with no words, no price range and no shop
 * (`SearchService.search`): what a no-word search groups per work is already grouped here. Each row
 * carries its work's `rayon`, so none of these reads joins "Book": on 20 000 books the joins were
 * 25 ms of a 66 ms search.
 *
 * Each fragment reads one table under the alias its doc names, for one `scope`, and takes the
 * caller's conditions on that table's own columns (unqualified): every value a bound parameter.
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

/** A `WorkOfferSummary` row's own condition bit: a comparison of the enum per value, no cast per row. */
export function rowConditionBit(conditions: readonly string[]): Prisma.Sql {
  const cases = conditions.map((value) => Prisma.sql`WHEN ${value}::"BookCondition" THEN ${enumBit('BookCondition', value)}`);
  return Prisma.sql`CASE "condition" ${Prisma.join(cases, ' ')} END`;
}

/**
 * The (work, shop) pairs of `WorkOfferSummary` counted per shop in `scope`, one row per shop holding
 * any copy in stock, in any language: `storeId`, `count` (its works with a row of the scope passing
 * `kept`) and `kept` (whether any does). A pair counts once: on its row of the lowest condition
 * among those `conditions` keeps (`shopConditionBits`, the pair's conditions in the scope, on every
 * row of it), so no grouping per (work, shop) (20 000 books: 11 ms to 3). `conditions` null: every
 * condition.
 */
export function shopsOfOffers(scope: string, kept: Prisma.Sql, conditions: readonly string[] | null, allConditions: readonly string[]): Prisma.Sql {
  const pair = conditions === null ? Prisma.sql`"shopConditionBits"` : Prisma.sql`("shopConditionBits" & ${conditionMask(conditions)})`;
  const inScope = Prisma.sql`"scope" = ${scope} AND ${kept}`;
  // Every shop with a copy is listed, at 0 when the scope has none of its works: '*' holds them all.
  return Prisma.sql`
    SELECT "storeId", count(*) FILTER (WHERE ${inScope} AND (${pair} & -${pair}) = ${rowConditionBit(allConditions)})::int AS "count", bool_or(${inScope}) AS "kept"
    FROM "WorkOfferSummary"
    WHERE "scope" IN ('*', ${scope})
    GROUP BY "storeId"`;
}

/**
 * The works of `WorkStockSummary` in `scope` grouped on what the facets read: `rayon`,
 * `conditionBits`, `cityBits` and `conditionsByCity` (a few hundred groups, not one per work), with
 * `books` (how many) and, over the works `kept` (a condition on the group's columns), `minPriceXaf`
 * and `maxPriceXaf`. The caller derives each group's facet columns from these.
 */
export function stockGroups(scope: string, kept: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT "rayon", "conditionBits", "cityBits", "conditionsByCity", count(*) AS "books",
           min("minPriceXaf") FILTER (WHERE ${kept}) AS "minPriceXaf", max("maxPriceXaf") FILTER (WHERE ${kept}) AS "maxPriceXaf"
    FROM "WorkStockSummary"
    WHERE "scope" = ${scope}
    GROUP BY "rayon", "conditionBits", "cityBits", "conditionsByCity"`;
}

/**
 * The language facet: `value`, each language a work is on sale in, and `count`, the works whose
 * row of that language passes `kept`.
 */
export function languageCounts(kept: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT "scope" AS "value", count(*) FILTER (WHERE ${kept})::int AS "count"
    FROM "WorkStockSummary"
    WHERE "scope" <> '*'
    GROUP BY "scope"`;
}

/** The works of `WorkStockSummary` in `scope` passing `kept`: `workId`, `minPriceXaf`, `newestAt`. */
export function keptWorks(scope: string, kept: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT "workId", "minPriceXaf", "newestAt"
    FROM "WorkStockSummary"
    WHERE "scope" = ${scope} AND ${kept}`;
}

/**
 * The works with a `WorkOfferSummary` row of `scope` passing `kept`, over those rows: `workId`,
 * `minPriceXaf`, `maxPriceXaf` and `newestAt`. Only the kept rows are grouped.
 */
export function keptOffers(scope: string, kept: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT "workId", min("minPriceXaf") AS "minPriceXaf", max("maxPriceXaf") AS "maxPriceXaf", max("newestAt") AS "newestAt"
    FROM "WorkOfferSummary"
    WHERE "scope" = ${scope} AND ${kept}
    GROUP BY "workId"`;
}

/**
 * The `WorkOfferSummary` rows of `scope` of the works of the CTE `page` passing `kept`: `workId`,
 * `storeId`, `minPriceXaf`, and the row's cover copy, `coverListingId` and `coverCreatedAt`.
 */
export function pageOffers(scope: string, kept: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT "workId", "storeId", "minPriceXaf", "coverListingId", "coverCreatedAt"
    FROM "WorkOfferSummary"
    WHERE "workId" IN (SELECT "workId" FROM page) AND "scope" = ${scope} AND ${kept}`;
}

/** The summary row in `scope` of each work of the CTE `page` (`workId`): its `shopsCount` and its cover, `listingId`. */
export function pageSummaries(scope: string): Prisma.Sql {
  return Prisma.sql`
    SELECT s."workId", s."shopsCount", s."coverListingId" AS "listingId"
    FROM "WorkStockSummary" s
    WHERE s."workId" IN (SELECT "workId" FROM page) AND s."scope" = ${scope}`;
}
