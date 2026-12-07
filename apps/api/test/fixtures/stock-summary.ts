/**
 * The stock summary of story 05-06 as the tests read it, and its recomputation from "Listing" and
 * "Store", written here from the public-copy rule (`IN_STOCK` + `approvedShop()` of
 * `catalog/in-stock-copies.ts`: published, available stock above 0, approved shop), not from the
 * migration's functions: the two must agree for every book after every write.
 *
 * Both answer the same shape, ordered, so a test compares them with `toEqual`. The bit sets are
 * decoded into the sorted names of their values (bit = enum position − 1): a book's conditions and
 * cities, its offers as `CITY:CONDITION` (`conditionsByCity`, element i = the city of enum position
 * i, one element per city), an offer's shop's conditions (`shopConditionBits`). The book's `rayon` and
 * `language` are compared too (copied from "Book").
 * `run` is any client's query function: a Prisma client or transaction (`$queryRawUnsafe`), or a
 * `pg` client (migration tests).
 */
export type Run = (sql: string, params: unknown[]) => Promise<unknown[]>;

export const prismaRun =
  (db: { $queryRawUnsafe: <T = unknown>(sql: string, ...values: unknown[]) => Promise<T> }): Run =>
  (sql, params) =>
    db.$queryRawUnsafe<unknown[]>(sql, ...params);

export const pgRun =
  (db: { query: (sql: string, params: unknown[]) => Promise<{ rows: unknown[] }> }): Run =>
  async (sql, params) =>
    (await db.query(sql, params)).rows;

export type SummaryState = { offers: unknown[]; books: unknown[] };

const OFFER_COLUMNS = `"bookId"::text AS "bookId", "storeId"::text AS "storeId", "condition"::text AS "condition", "city"::text AS "city",
  "rayon"::text AS "rayon", "language", "shopConditions", "minPriceXaf", "maxPriceXaf", to_char("newestAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "newestAt",
  "coverListingId"::text AS "coverListingId", to_char("coverCreatedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "coverCreatedAt"`;
const BOOK_COLUMNS = `"bookId"::text AS "bookId", "rayon"::text AS "rayon", "language", "offers", "cityCount", "shopsCount", "minPriceXaf", "maxPriceXaf", to_char("newestAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "newestAt",
  "conditions", "cities", "coverListingId"::text AS "coverListingId", to_char("coverCreatedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "coverCreatedAt"`;

/** What the summary tables hold for the books `bookIds`. */
export async function storedSummary(run: Run, bookIds: string[]): Promise<SummaryState> {
  const decode = (bits: string, type: string) =>
    `ARRAY(SELECT e.v::text FROM unnest(enum_range(NULL::"${type}")) WITH ORDINALITY e(v, i) WHERE ${bits} & (1 << (e.i - 1)::int) <> 0 ORDER BY e.v::text)`;
  const offers = await run(
    `SELECT ${OFFER_COLUMNS} FROM (
       SELECT o.*, ${decode('o."shopConditionBits"', 'BookCondition')} AS "shopConditions"
       FROM "BookOfferSummary" o WHERE o."bookId" = ANY($1::uuid[])) x
     ORDER BY "bookId", "storeId", "condition"`,
    [bookIds],
  );
  const books = await run(
    `SELECT ${BOOK_COLUMNS} FROM (
       SELECT s.*, ${decode('s."conditionBits"', 'BookCondition')} AS "conditions", ${decode('s."cityBits"', 'City')} AS "cities",
              ARRAY(SELECT ci.v::text || ':' || co.v::text
                    FROM unnest(enum_range(NULL::"City")) WITH ORDINALITY ci(v, i)
                    CROSS JOIN unnest(enum_range(NULL::"BookCondition")) WITH ORDINALITY co(v, j)
                    WHERE COALESCE(s."conditionsByCity"[ci.i], 0) & (1 << (co.j - 1)::int) <> 0 ORDER BY 1) AS "offers",
              cardinality(s."conditionsByCity") AS "cityCount"
       FROM "BookStockSummary" s WHERE s."bookId" = ANY($1::uuid[])) x
     ORDER BY "bookId"`,
    [bookIds],
  );
  return { offers, books };
}

/** The summary of the books `bookIds` recomputed from their copies and shops. */
export async function recomputedSummary(run: Run, bookIds: string[]): Promise<SummaryState> {
  const copies = `c AS (
    SELECT l."id", l."bookId", l."storeId", l."condition", s."city", b."rayon", b."language", l."priceXaf", l."createdAt"
    FROM "Listing" l JOIN "Store" s ON s."id" = l."storeId" JOIN "Book" b ON b."id" = l."bookId"
    WHERE l."bookId" = ANY($1::uuid[]) AND l."status" = 'PUBLISHED' AND l."quantity" - l."reservedQuantity" > 0 AND s."status" = 'APPROVED')`;
  const cover = (column: string) => `(array_agg(${column} ORDER BY "priceXaf", "createdAt", "id"))[1]`;
  const offers = await run(
    `WITH ${copies}
     SELECT ${OFFER_COLUMNS} FROM (
       SELECT "bookId", "storeId", "condition", "city", "rayon", "language",
              (SELECT array_agg(DISTINCT p."condition"::text ORDER BY p."condition"::text) FROM c p
               WHERE p."bookId" = g."bookId" AND p."storeId" = g."storeId") AS "shopConditions",
              min("priceXaf") AS "minPriceXaf", max("priceXaf") AS "maxPriceXaf",
              max("createdAt") AS "newestAt", ${cover('"id"')} AS "coverListingId", ${cover('"createdAt"')} AS "coverCreatedAt"
       FROM c g GROUP BY "bookId", "storeId", "condition", "city", "rayon", "language") x
     ORDER BY "bookId", "storeId", "condition"`,
    [bookIds],
  );
  const books = await run(
    `WITH ${copies}
     SELECT ${BOOK_COLUMNS} FROM (
       SELECT "bookId", "rayon", "language",
              array_agg(DISTINCT "city"::text || ':' || "condition"::text ORDER BY "city"::text || ':' || "condition"::text) AS "offers",
              cardinality(enum_range(NULL::"City")) AS "cityCount", count(DISTINCT "storeId")::int AS "shopsCount", min("priceXaf") AS "minPriceXaf", max("priceXaf") AS "maxPriceXaf",
              max("createdAt") AS "newestAt",
              array_agg(DISTINCT "condition"::text ORDER BY "condition"::text) AS "conditions", array_agg(DISTINCT "city"::text ORDER BY "city"::text) AS "cities",
              ${cover('"id"')} AS "coverListingId", ${cover('"createdAt"')} AS "coverCreatedAt"
       FROM c GROUP BY "bookId", "rayon", "language") x
     ORDER BY "bookId"`,
    [bookIds],
  );
  return { offers, books };
}
