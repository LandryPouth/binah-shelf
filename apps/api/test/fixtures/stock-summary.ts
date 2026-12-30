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

/*
 * Story 15-11: the group of printings that are one work, and the summaries per work and scope
 * (`WorkStockSummary`, `WorkOfferSummary`), with their recomputation from "Book", "Listing" and
 * "Store": the oldest printing of the same compared title and author heads the work (a printing
 * whose key is null stands alone), the work's rayon is its oldest printing's that has one, and each
 * scope ('*' every copy, or a language: the copies of the printings in it) groups those copies.
 */

export type WorkState = { groups: unknown[]; offers: unknown[]; works: unknown[] };

const WORK_OFFER_COLUMNS = `"workId"::text AS "workId", "scope", "storeId"::text AS "storeId", "condition"::text AS "condition", "city"::text AS "city",
  "rayon"::text AS "rayon", "shopConditions", "minPriceXaf", "maxPriceXaf", to_char("newestAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "newestAt",
  "coverListingId"::text AS "coverListingId", to_char("coverCreatedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "coverCreatedAt"`;
const WORK_COLUMNS = `"workId"::text AS "workId", "scope", "rayon"::text AS "rayon", "offers", "cityCount", "shopsCount", "minPriceXaf", "maxPriceXaf", to_char("newestAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "newestAt",
  "conditions", "cities", "coverListingId"::text AS "coverListingId", to_char("coverCreatedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "coverCreatedAt"`;

/** Every printing sharing a key or a stored work with `bookIds`: a test names one, its siblings follow. */
async function familyOf(run: Run, bookIds: string[]): Promise<string[]> {
  const rows = await run(
    `SELECT DISTINCT b."id"::text AS "id" FROM "Book" a JOIN "Book" b
       ON b."id" = a."id" OR b."workId" = a."workId" OR public.binah_work_key(b."title", b."author") = public.binah_work_key(a."title", a."author")
     WHERE a."id" = ANY($1::uuid[]) ORDER BY 1`,
    [bookIds],
  );
  return (rows as Array<{ id: string }>).map((row) => row.id);
}

/** The groups and the per-work summaries the database holds for the works of `bookIds`. */
export async function storedWorks(run: Run, bookIds: string[]): Promise<WorkState> {
  const family = await familyOf(run, bookIds);
  const decode = (bits: string, type: string) =>
    `ARRAY(SELECT e.v::text FROM unnest(enum_range(NULL::"${type}")) WITH ORDINALITY e(v, i) WHERE ${bits} & (1 << (e.i - 1)::int) <> 0 ORDER BY e.v::text)`;
  const groups = await run(
    `SELECT "id"::text AS "id", "workId"::text AS "workId", "workRayon"::text AS "workRayon" FROM "Book" WHERE "id" = ANY($1::uuid[]) ORDER BY 1`,
    [family],
  );
  // Rows under any id of the family: a row left under a former head is seen too.
  const where = `"workId" = ANY($1::uuid[])`;
  const offers = await run(
    `SELECT ${WORK_OFFER_COLUMNS} FROM (
       SELECT o.*, ${decode('o."shopConditionBits"', 'BookCondition')} AS "shopConditions" FROM "WorkOfferSummary" o WHERE o.${where}) x
     ORDER BY "workId", "scope", "storeId", "condition"`,
    [family],
  );
  const works = await run(
    `SELECT ${WORK_COLUMNS} FROM (
       SELECT s.*, ${decode('s."conditionBits"', 'BookCondition')} AS "conditions", ${decode('s."cityBits"', 'City')} AS "cities",
              ARRAY(SELECT ci.v::text || ':' || co.v::text
                    FROM unnest(enum_range(NULL::"City")) WITH ORDINALITY ci(v, i)
                    CROSS JOIN unnest(enum_range(NULL::"BookCondition")) WITH ORDINALITY co(v, j)
                    WHERE COALESCE(s."conditionsByCity"[ci.i], 0) & (1 << (co.j - 1)::int) <> 0 ORDER BY 1) AS "offers",
              cardinality(s."conditionsByCity") AS "cityCount"
       FROM "WorkStockSummary" s WHERE s.${where}) x
     ORDER BY "workId", "scope"`,
    [family],
  );
  return { groups, offers, works };
}

/** The same, recomputed from the printings, their copies and shops. */
export async function recomputedWorks(run: Run, bookIds: string[]): Promise<WorkState> {
  const family = await familyOf(run, bookIds);
  // The head and the rayon are read over every book of the key, not only the family asked.
  const grouped = `g AS (
    SELECT b."id", b."language",
      COALESCE((SELECT o."id" FROM "Book" o WHERE public.binah_work_key(o."title", o."author") = public.binah_work_key(b."title", b."author") ORDER BY o."createdAt", o."id" LIMIT 1), b."id") AS "workId",
      CASE WHEN public.binah_work_key(b."title", b."author") IS NULL THEN b."rayon"
        ELSE (SELECT o."rayon" FROM "Book" o WHERE public.binah_work_key(o."title", o."author") = public.binah_work_key(b."title", b."author") AND o."rayon" IS NOT NULL ORDER BY o."createdAt", o."id" LIMIT 1) END AS "workRayon"
    FROM "Book" b WHERE b."id" = ANY($1::uuid[]))`;
  const copies = `${grouped}, c AS (
    SELECT l."id", g."workId", g."workRayon" AS "rayon", g."language", l."storeId", l."condition", s."city", l."priceXaf", l."createdAt"
    FROM g JOIN "Listing" l ON l."bookId" = g."id" JOIN "Store" s ON s."id" = l."storeId"
    WHERE l."status" = 'PUBLISHED' AND l."quantity" - l."reservedQuantity" > 0 AND s."status" = 'APPROVED'),
  scoped AS (SELECT c.*, '*' AS "scope" FROM c UNION ALL SELECT c.*, c."language" FROM c WHERE c."language" IS NOT NULL)`;
  const cover = (column: string) => `(array_agg(${column} ORDER BY "priceXaf", "createdAt", "id"))[1]`;
  const groups = await run(
    `WITH ${grouped} SELECT "id"::text AS "id", "workId"::text AS "workId", "workRayon"::text AS "workRayon" FROM g ORDER BY 1`,
    [family],
  );
  const offers = await run(
    `WITH ${copies}
     SELECT ${WORK_OFFER_COLUMNS} FROM (
       SELECT "workId", "scope", "storeId", "condition", "city", "rayon",
              (SELECT array_agg(DISTINCT p."condition"::text ORDER BY p."condition"::text) FROM scoped p
               WHERE p."workId" = q."workId" AND p."scope" = q."scope" AND p."storeId" = q."storeId") AS "shopConditions",
              min("priceXaf") AS "minPriceXaf", max("priceXaf") AS "maxPriceXaf",
              max("createdAt") AS "newestAt", ${cover('"id"')} AS "coverListingId", ${cover('"createdAt"')} AS "coverCreatedAt"
       FROM scoped q GROUP BY "workId", "scope", "storeId", "condition", "city", "rayon") x
     ORDER BY "workId", "scope", "storeId", "condition"`,
    [family],
  );
  const works = await run(
    `WITH ${copies}
     SELECT ${WORK_COLUMNS} FROM (
       SELECT "workId", "scope", "rayon",
              array_agg(DISTINCT "city"::text || ':' || "condition"::text ORDER BY "city"::text || ':' || "condition"::text) AS "offers",
              cardinality(enum_range(NULL::"City")) AS "cityCount", count(DISTINCT "storeId")::int AS "shopsCount", min("priceXaf") AS "minPriceXaf", max("priceXaf") AS "maxPriceXaf",
              max("createdAt") AS "newestAt",
              array_agg(DISTINCT "condition"::text ORDER BY "condition"::text) AS "conditions", array_agg(DISTINCT "city"::text ORDER BY "city"::text) AS "cities",
              ${cover('"id"')} AS "coverListingId", ${cover('"createdAt"')} AS "coverCreatedAt"
       FROM scoped GROUP BY "workId", "scope", "rayon") x
     ORDER BY "workId", "scope"`,
    [family],
  );
  return { groups, offers, works };
}
