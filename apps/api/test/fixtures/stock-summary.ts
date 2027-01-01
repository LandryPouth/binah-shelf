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
 * Since story 15-12 the two titles of a pair (below) are one work.
 */

export type WorkState = { groups: unknown[]; offers: unknown[]; works: unknown[] };

const WORK_OFFER_COLUMNS = `"workId"::text AS "workId", "scope", "storeId"::text AS "storeId", "condition"::text AS "condition", "city"::text AS "city",
  "rayon"::text AS "rayon", "shopConditions", "minPriceXaf", "maxPriceXaf", to_char("newestAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "newestAt",
  "coverListingId"::text AS "coverListingId", to_char("coverCreatedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "coverCreatedAt"`;
const WORK_COLUMNS = `"workId"::text AS "workId", "scope", "rayon"::text AS "rayon", "offers", "cityCount", "shopsCount", "minPriceXaf", "maxPriceXaf", to_char("newestAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "newestAt",
  "conditions", "cities", "coverListingId"::text AS "coverListingId", to_char("coverCreatedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "coverCreatedAt"`;

/** Every printing sharing a compared author or a stored work with `bookIds`: a test names one, its siblings follow. */
export async function familyOf(run: Run, bookIds: string[]): Promise<string[]> {
  const rows = await run(
    `SELECT DISTINCT b."id"::text AS "id" FROM "Book" a JOIN "Book" b
       ON b."id" = a."id" OR b."workId" = a."workId" OR public.binah_work_author(b."author") = public.binah_work_author(a."author")
     WHERE a."id" = ANY($1::uuid[]) ORDER BY 1`,
    [bookIds],
  );
  return (rows as Array<{ id: string }>).map((row) => row.id);
}

/*
 * Story 15-12: which French and English titles are one book, recomputed here from "Book",
 * "BookTitleAlias" and "BookTitleAliasVoucher" without the migration's pair functions (only the
 * compared title and author come from the database): a link is an alias of one printing that names
 * another printing of the same compared author in the other language; it is sure when the owner
 * gave it, an open source gave it, or two shops typed it, on either side; a removed alias refuses it,
 * and so do volumes that differ unless the owner gave it (story 15-16); each title has one partner at
 * most (the owner's link first, then a source's, then two shops'; then the one sure first).
 */

/** The volume numbers of a normalised title, sorted (« tome ii » is 2); a first word « vol » is none. */
function volumesOf(title: string): number[] {
  const pattern = /(?:^|[^a-z0-9])(?:(?:tome|volume|vol|book|livre|partie|part)(?:[.\s]*(?=[0-9])|[.\s]+)|t\.\s*)([0-9]+|x{1,3}(?:ix|iv|v?i{0,3})|ix|iv|vi{0,3}|i{1,3})(?![a-z0-9])/g;
  const value: Record<string, number> = { i: 1, v: 5, x: 10 };
  return [...title.replace(/^[^a-z0-9]*vol(?![a-z0-9])/, '').matchAll(pattern)]
    .map(([, found]) =>
      /^[0-9]+$/.test(found!)
        ? Number(found)
        : [...found!].reduce((total, letter, i) => total + (value[letter]! < (value[found![i + 1] ?? ''] ?? 0) ? -value[letter]! : value[letter]!), 0),
    )
    .sort((a, b) => a - b);
}

function volumesAgree(a: string, b: string): boolean {
  const digits = (title: string) =>
    title
      .replace(/\b([0-9]{1,3})[\s\u00a0\u202f.,](?=[0-9]{3}\b)/g, '$1')
      .replace(/[^0-9]+/g, ' ')
      .trim();
  return volumesOf(a).join() === volumesOf(b).join() && !(digits(a) && digits(b) && digits(a) !== digits(b));
}

type PairPrinting = { id: string; key: string; language: string | null; title: string; createdAt: string };
type PairAlias = { id: string; bookId: string; language: string; named: string | null; source: string; kind: string; removed: boolean; createdAt: string; vouchers: Array<[string, string]> };

/** The pairs among the printings `family`, as `[key, key]`. */
export async function recomputedPairs(run: Run, family: string[]): Promise<Array<[string, string]>> {
  const at = (column: string) => `to_char(${column}, 'YYYY-MM-DD"T"HH24:MI:SS.MS')`;
  const printings = (await run(
    `SELECT "id"::text AS "id", public.binah_work_key("title", "author") AS "key", "language", public.binah_normalise("title") AS "title", ${at('"createdAt"')} AS "createdAt"
     FROM "Book" WHERE "id" = ANY($1::uuid[]) AND public.binah_work_key("title", "author") IS NOT NULL ORDER BY "createdAt", "id"`,
    [family],
  )) as PairPrinting[];
  const aliases = (await run(
    `SELECT a."id"::text AS "id", a."bookId"::text AS "bookId", a."language", public.binah_work_key(a."title", b."author") AS "named",
       a."source"::text AS "source", a."kind"::text AS "kind", a."removedAt" IS NOT NULL AS "removed", ${at('a."createdAt"')} AS "createdAt",
       COALESCE((SELECT json_agg(json_build_array(x."storeId", ${at('x."at"')})) FROM (
         -- Through jsonb: an earlier migration's test reads a schema without "publishedAt" yet.
         SELECT v."storeId", (CASE WHEN to_jsonb(v) ? 'publishedAt' THEN to_jsonb(v) ->> 'publishedAt' ELSE to_jsonb(v) ->> 'createdAt' END)::timestamp AS "at"
         FROM "BookTitleAliasVoucher" v WHERE v."aliasId" = a."id") x WHERE x."at" IS NOT NULL), '[]'::json) AS "vouchers"
     FROM "BookTitleAlias" a JOIN "Book" b ON b."id" = a."bookId" WHERE a."bookId" = ANY($1::uuid[])`,
    [family],
  )) as PairAlias[];
  const byId = new Map(printings.map((p) => [p.id, p]));
  const spoken = new Set(printings.map((p) => `${p.key}|${p.language}`));
  const both = (a: string, b: string) => [a, b].sort().join('|');
  const two = (language: string | null) => language === 'fr' || language === 'en';
  const links = new Map<string, Array<PairAlias>>();
  const refused = new Set<string>();
  for (const alias of aliases) {
    const from = byId.get(alias.bookId);
    if (!from || !alias.named || alias.named === from.key || !two(alias.language) || !spoken.has(`${alias.named}|${alias.language}`)) continue;
    const pair = both(from.key, alias.named);
    if (!two(from.language) || from.language === alias.language) continue;
    if (alias.removed) refused.add(pair);
    else links.set(pair, [...(links.get(pair) ?? []), alias]);
  }
  const born = (key: string) => printings.find((p) => p.key === key)!.createdAt;
  const titleOf = (key: string) => printings.find((p) => p.key === key)!.title;
  const sure: Array<{ keys: [string, string]; rank: number; at: string; variant: number; id: string }> = [];
  for (const [pair, found] of links) {
    const keys = pair.split('|') as [string, string];
    const owner = found.filter((a) => a.source === 'OWNER');
    if (refused.has(pair) || (!owner.length && !volumesAgree(titleOf(keys[0]), titleOf(keys[1])))) continue;
    const open = found.filter((a) => ['OPEN_LIBRARY', 'WIKIDATA', 'BNF'].includes(a.source));
    const shops = new Map<string, string>();
    for (const [store, when] of found.flatMap((a) => a.vouchers)) if (!shops.has(store) || when < shops.get(store)!) shops.set(store, when);
    const second = [...shops.values()].sort()[1];
    const [rank, evidence, since] = owner.length
      ? [0, owner, owner.map((a) => a.createdAt).sort()[0]!]
      : open.length
        ? [1, open, open.map((a) => a.createdAt).sort()[0]!]
        : [2, found, second];
    if (since === undefined) continue;
    sure.push({
      keys,
      rank,
      at: [since, born(keys[0]), born(keys[1])].sort()[2]!,
      variant: evidence.every((a) => a.kind === 'VARIANT') ? 1 : 0,
      id: evidence.map((a) => a.id).sort()[0]!,
    });
  }
  sure.sort((a, b) => a.rank - b.rank || a.at.localeCompare(b.at) || a.variant - b.variant || a.id.localeCompare(b.id));
  const taken = new Set<string>();
  const pairs: Array<[string, string]> = [];
  for (const { keys } of sure) {
    if (keys.some((key) => taken.has(key))) continue;
    keys.forEach((key) => taken.add(key));
    pairs.push(keys);
  }
  return pairs;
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
  // The head and the rayon are read over every printing of the key, or of the two keys of a pair (15-12).
  const pairs = await recomputedPairs(run, family);
  const books = (await run(
    `SELECT "id"::text AS "id", public.binah_work_key("title", "author") AS "key", "rayon"::text AS "rayon"
     FROM "Book" WHERE "id" = ANY($1::uuid[]) ORDER BY "createdAt", "id"`,
    [family],
  )) as Array<{ id: string; key: string | null; rayon: string | null }>;
  const groupOf = (book: { id: string; key: string | null }) => pairs.find((pair) => book.key !== null && pair.includes(book.key))?.[0] ?? book.key ?? book.id;
  const heads = new Map<string, { id: string; rayon: string | null }>();
  for (const book of books) {
    const head = heads.get(groupOf(book));
    if (!head) heads.set(groupOf(book), { id: book.id, rayon: book.rayon });
    else head.rayon ??= book.rayon;
  }
  const grouped = `g AS (
    SELECT b."id", b."language", x."workId", x."workRayon"
    FROM "Book" b JOIN unnest($1::uuid[], $2::uuid[], $3::"Rayon"[]) x("id", "workId", "workRayon") ON x."id" = b."id")`;
  const values = [books.map((b) => b.id), books.map((b) => heads.get(groupOf(b))!.id), books.map((b) => heads.get(groupOf(b))!.rayon)];
  const copies = `${grouped}, c AS (
    SELECT l."id", g."workId", g."workRayon" AS "rayon", g."language", l."storeId", l."condition", s."city", l."priceXaf", l."createdAt"
    FROM g JOIN "Listing" l ON l."bookId" = g."id" JOIN "Store" s ON s."id" = l."storeId"
    WHERE l."status" = 'PUBLISHED' AND l."quantity" - l."reservedQuantity" > 0 AND s."status" = 'APPROVED'),
  scoped AS (SELECT c.*, '*' AS "scope" FROM c UNION ALL SELECT c.*, c."language" FROM c WHERE c."language" IS NOT NULL)`;
  const cover = (column: string) => `(array_agg(${column} ORDER BY "priceXaf", "createdAt", "id"))[1]`;
  const groups = await run(
    `WITH ${grouped} SELECT "id"::text AS "id", "workId"::text AS "workId", "workRayon"::text AS "workRayon" FROM g ORDER BY 1`,
    values,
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
    values,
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
    values,
  );
  return { groups, offers, works };
}
