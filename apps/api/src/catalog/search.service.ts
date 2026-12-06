import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import type { BookCondition } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { copyDetails, countsByCity, cte, inStockCopies, shopIdsWhere, topShops } from './in-stock-copies.js';
import { CITIES, CONDITIONS, RAYONS, type SearchFilters, type SearchSort, STORE_FACET_LIMIT } from './search-filters.js';
import {
  encodeCursor,
  escapeLike,
  oneEditAnchors,
  oneEditPatterns,
  PREFIX_MAX_LENGTH,
  SEARCH_PAGE_SIZE,
  searchScope,
  SUGGEST_AUTHORS,
  SUGGEST_SIZE,
  type SearchCursor,
  type SearchQuery,
} from './search-query.js';
import type { EditionLabelDto } from './edition-label.dto.js';
import type { SearchFacetCountDto, SearchFacetsDto, SearchItemDto, SearchResultsDto, SuggestResultsDto } from './search.dto.js';

/**
 * What a book is searched by: title, author, and its editions' publishers and ISBN digits,
 * normalised. A column Postgres generates and stores on every write, the editions' part kept by
 * a trigger on each edition's write (migrations 20261129120000_book_search,
 * 20261201120000_catalogue_reference, 20261202130000_book_editions), so a search reads it
 * instead of normalising every book again. The work is found, with every edition's copies.
 */
const SEARCH_TEXT = Prisma.sql`b."searchText"`;

/**
 * Where a copy's photo may come from (review round 3): an uploaded image of OUR Cloudinary
 * cloud (`CLOUDINARY_CLOUD_NAME`; unset, no Cloudinary photo is shown), or, in development
 * and tests only, a dev-seed file by its bare name. Strict charset and no `..`: no proxy
 * delivery (`fetch/`), no remote overlay, no path that a browser would resolve elsewhere on
 * our own origin. The database refuses the same shapes (CHECK `Listing_photoUrl_allowed`,
 * which cannot know the cloud's name); checked again here so a row written around it never
 * reaches a reader's browser.
 */
const CLOUDINARY_UPLOAD =
  /^https:\/\/res\.cloudinary\.com\/([a-z0-9_-]+)\/image\/upload\/[A-Za-z0-9/_.,-]+$/;
const SEED_FILE = /^\/seed\/listings\/[a-z0-9-]+\.webp$/;
const PHOTO_URL_MAX = 512;

export function allowedPhotoUrl(
  value: string | null,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  if (value === null || value.length > PHOTO_URL_MAX || value.includes('..'))
    return null;
  const cloud = CLOUDINARY_UPLOAD.exec(value)?.[1];
  if (cloud !== undefined)
    return cloud === env.CLOUDINARY_CLOUD_NAME ? value : null;
  const dev = env.NODE_ENV === 'development' || env.NODE_ENV === 'test';
  return dev && SEED_FILE.test(value) ? value : null;
}

/**
 * Longest a search may run in the database before Postgres stops it (both statements, one
 * transaction): far above the p95 budget, it only bounds a pathological query (six typo-tolerant
 * 5-letter words on a large catalogue) so it cannot hold a connection.
 */
export const SEARCH_STATEMENT_TIMEOUT_MS = 2_000;

/**
 * The live search's limit (review 06-05): it is asked at every pause in the typing, and a
 * reader who typed on has aborted it client-side while Postgres keeps running it. An answer
 * later than this is worth nothing to a reader typing on: it stops, `SEARCH_TOO_SLOW`, and
 * the dropdown stays as it was (Enter still opens the full search, under the full limit).
 * Far above the CI p95 (search.e2e-spec.ts, suggest cases).
 */
export const SUGGEST_STATEMENT_TIMEOUT_MS = 500;

/** The query's text and words after `binah_normalise`, the same normalisation as the books'. */
export type Normalised = { text: string; words: string[] };

/** Where a 1–2 letter word may start: the text's start, or after a space, an apostrophe or a hyphen. */
const WORD_STARTS = ['', '% ', "%'", '%-'];

/**
 * The word is in the book's search text: as a word start (1–2 letters), anywhere (3–4),
 * or within one edit (5+). The word is normalised BEFORE it is escaped, so `unaccent`
 * cannot turn a full-width ％ or ＿ back into a wildcard. Every pattern can be served by
 * Book_searchText_idx (trigrams); the planner reads the table instead when a word is too
 * common for the index to help. Either way only the stored text is compared (the story's
 * p95 test on 20 000 books bounds it).
 */
function wordMatches(word: string): Prisma.Sql {
  const length = Array.from(word).length;
  const patterns =
    length <= PREFIX_MAX_LENGTH
      ? WORD_STARTS.map((start) => `${start}${escapeLike(word)}%`)
      : oneEditPatterns(word).map((pattern) => `%${pattern}%`);
  // One LIKE per pattern, OR-ed, not `LIKE ANY (ARRAY[…])`: the planner can serve each
  // pattern from Book_searchText_idx (a bitmap OR) when the words are selective, and still
  // reads the table when they are not. An array of patterns can never use the index.
  const anyOf = (list: string[]) =>
    Prisma.sql`(${Prisma.join(
      list.map((pattern) => Prisma.sql`${SEARCH_TEXT} LIKE ${pattern}`),
      ' OR ',
    )})`;
  const anchors = length <= PREFIX_MAX_LENGTH ? [] : oneEditAnchors(word);
  if (anchors.length === 0) return anyOf(patterns);
  // A typo-tolerant word: the two anchors first (two LIKEs per book, index-servable), the
  // ~4n one-edit variants only on the books that kept one (review round 2: 30 LIKEs per
  // book on every search was the cost).
  return Prisma.sql`(${anyOf(anchors.map((anchor) => `%${anchor}%`))} AND ${anyOf(patterns)})`;
}

/** No query (story 06-02: a filter alone): every book. Read from `b` (Book); the sellers' edition search (story 04-02) reads it too. */
export function matches(query: SearchQuery | null, normalised: Normalised): Prisma.Sql {
  if (query === null) return Prisma.sql`TRUE`;
  if (query.kind === 'isbn')
    return Prisma.sql`${SEARCH_TEXT} LIKE ${`%${query.digits}%`}`;
  const words = normalised.words.filter((word) => word.length > 0);
  if (words.length === 0) return Prisma.sql`FALSE`;
  return Prisma.join(words.map(wordMatches), ' AND ');
}

/**
 * Exact title first, then the query inside the title, then inside the author, then the rest
 * (the publisher, a typo). Read from the stored, normalised columns of the title and author.
 */
export function rank(query: SearchQuery | null, normalised: Normalised): Prisma.Sql {
  if (query === null || query.kind === 'isbn') return Prisma.sql`0`;
  const inside = `%${escapeLike(normalised.text)}%`;
  return Prisma.sql`CASE
    WHEN b."searchTitle" = ${normalised.text} THEN 0
    WHEN b."searchTitle" LIKE ${inside} THEN 1
    WHEN b."searchAuthor" LIKE ${inside} THEN 2
    ELSE 3 END`;
}

/**
 * Closeness to the whole query, to order books of the same rank (never a filter). Only the
 * books found through a typo (rank 3) need it: a book whose title or author contains the
 * query scores 1 anyway, and skipping `word_similarity` there saves most of a broad search's
 * time (review round 2: ~40 % on 6 000 matching books). Reads the rank `ranked` computed once.
 */
function score(query: SearchQuery | null, normalised: Normalised): Prisma.Sql {
  if (query === null || query.kind === 'isbn') return Prisma.sql`0::float8`;
  return Prisma.sql`CASE WHEN r."rank" < 3 THEN 1::float8 ELSE word_similarity(${normalised.text}, r."searchText") END`;
}

type Row = {
  total: number;
  books: number;
  shops: number;
  facets: FacetRow | null;
  items: Array<{
    rank: number;
    score: number;
    listingId: string;
    priceXaf: number;
    createdMs: number;
    condition: BookCondition;
    photoUrl: string | null;
    bookSlug: string;
    title: string;
    author: string;
    storeSlug: string;
    storeName: string;
    district: string;
    /** Only in an ISBN search, for a copy of another edition than the ISBN's. */
    edition: EditionLabelDto | null;
  }>;
};

type SuggestRow = {
  total: number;
  items: Row['items'];
  authors: Array<{ name: string; books: number; shops: number }>;
};

/** The facets' raw counts, as the statement answers them (assembled by `toFacets`). */
type FacetRow = {
  values: Array<{ family: 'rayon' | 'condition' | 'language'; value: string; count: number }> | null;
  cities: Array<{ city: string; count: number }> | null;
  shops: Array<{ slug: string; name: string; count: number }> | null;
  storesTotal: number;
  priceMin: number | null;
  priceMax: number | null;
};

/**
 * The results' order, each made total by the listing id: relevance (rank, closeness, then
 * price), price up or down, or the newest publication first. Read from `prefix` (`p.`) or
 * unqualified. A fixed text per sort, never a value. `byEdition` (an ISBN search, story
 * 04-01): the rank first in every order, so the ISBN's own copies (rank 0) come before the
 * copies of the work's other editions (rank 1), each group in the reader's order.
 */
function pageOrder(sort: SearchSort, prefix: '' | 'p.' = '', byEdition = false): Prisma.Sql {
  const keys: Record<SearchSort, string[]> = {
    relevance: ['"rank"', '"score" DESC', '"priceXaf"'],
    'price-asc': ['"priceXaf"'],
    'price-desc': ['"priceXaf" DESC'],
    newest: ['"createdAt" DESC'],
  };
  const grouped = byEdition && sort !== 'relevance' ? ['"rank"', ...keys[sort]] : keys[sort];
  return Prisma.raw([...grouped, '"listingId"'].map((key) => `${prefix}${key}`).join(', '));
}

/**
 * An ISBN search (story 04-01, décidé par l'humain le 02/12): the work is found, and each copy
 * ranks 0 when it is of the ISBN's edition, 1 when it is of another edition of the work. Read
 * from `c` (a copy of `inStockCopies`). The edition is found by its unique ISBN once.
 */
function editionRank(digits: string): Prisma.Sql {
  return Prisma.sql`CASE WHEN c."editionId" = (SELECT e."id" FROM "BookEdition" e WHERE e."isbn" = ${digits}) THEN 0 ELSE 1 END`;
}

/**
 * The copies of the CTE `page` (from `matches`) read in full, in the page order, as one
 * JSON array (`[]` when empty). Only the page's copies are read in full.
 */
function pageItems(sort: SearchSort, byEdition = false): Prisma.Sql {
  // An ISBN search names the edition of each copy of another edition (rank 1), to label it.
  const edition = byEdition
    ? Prisma.sql`CASE WHEN p."rank" = 1 THEN json_build_object('publisher', e."publisher", 'format', e."format", 'publishedYear', e."publishedYear") END`
    : Prisma.sql`NULL::json`;
  return Prisma.sql`COALESCE((
            SELECT json_agg(json_build_object(
                'rank', p."rank", 'score', p."score",
                'listingId', p."listingId", 'priceXaf', p."priceXaf", 'createdMs', (extract(epoch FROM p."createdAt") * 1000)::bigint, 'condition', d."condition",
                'photoUrl', d."photoUrl", 'bookSlug', b."slug", 'title', b."title", 'author', b."author",
                'storeSlug', d."storeSlug", 'storeName', d."storeName", 'district', d."district", 'edition', ${edition})
              ORDER BY ${pageOrder(sort, 'p.', byEdition)})
            FROM page p
            JOIN "Book" b ON b."id" = p."bookId"
            ${byEdition ? Prisma.sql`JOIN "BookEdition" e ON e."id" = p."editionId"` : Prisma.empty}
            JOIN (${copyDetails(cte('page'))}) d ON d."listingId" = p."listingId"
          ), '[]'::json)`;
}

function toItem(item: Row['items'][number]): SearchItemDto {
  return {
    listingId: item.listingId,
    book: { slug: item.bookSlug, title: item.title, author: item.author },
    store: { slug: item.storeSlug, name: item.storeName, district: item.district },
    condition: item.condition,
    photoUrl: allowedPhotoUrl(item.photoUrl),
    priceXaf: item.priceXaf,
    ...(item.edition ? { edition: item.edition } : {}),
  };
}

/**
 * The book's author, normalised: a stored column of its own (migration 20261201120000), so
 * neither the ISBN's digits (review 06-05: « 978 » made random author rows) nor the publisher
 * ever make an author row.
 */
const AUTHOR_TEXT = Prisma.sql`b."searchAuthor"`;

/**
 * The book's author (read from `b`) holds every word of the query, the way a word matches
 * (1–2 letters: a word start; longer: anywhere), without the typo tolerance: an author row
 * names the author the reader is typing. Never for an ISBN. Evaluated once per found book
 * (a column of `ranked`), never per copy.
 */
function authorMatches(query: SearchQuery, normalised: Normalised): Prisma.Sql {
  const words = normalised.words.filter((word) => word.length > 0);
  if (query.kind === 'isbn' || words.length === 0) return Prisma.sql`FALSE`;
  return Prisma.join(
    words.map((word) => {
      const patterns =
        Array.from(word).length <= PREFIX_MAX_LENGTH
          ? WORD_STARTS.map((start) => `${start}${escapeLike(word)}%`)
          : [`%${escapeLike(word)}%`];
      return Prisma.sql`(${Prisma.join(patterns.map((pattern) => Prisma.sql`${AUTHOR_TEXT} LIKE ${pattern}`), ' OR ')})`;
    }),
    ' AND ',
  );
}

/** A family of filters: each facet is counted with every family applied but its own. */
type Family = 'rayon' | 'condition' | 'price' | 'language' | 'city' | 'store';

/** Each active filter as a condition on the columns of `matches` (unqualified); bound parameters only. */
function filterConditions(filters: SearchFilters): Array<[Family, Prisma.Sql]> {
  const { rayon, conditions, priceMin, priceMax, language, city, store } = filters;
  const list: Array<[Family, Prisma.Sql]> = [];
  if (rayon !== null) list.push(['rayon', Prisma.sql`"rayon"::text = ${rayon}`]);
  if (conditions.length > 0) list.push(['condition', Prisma.sql`"condition"::text = ANY(${conditions}::text[])`]);
  if (priceMin !== null || priceMax !== null)
    list.push(['price', Prisma.sql`"priceXaf" BETWEEN ${priceMin ?? 0} AND ${priceMax ?? 2_147_483_647}`]);
  if (language !== null) list.push(['language', Prisma.sql`"language" = ${language}`]);
  if (city !== null) list.push(['city', Prisma.sql`"storeId" IN (${shopIdsWhere({ city, slug: null })})`]);
  if (store !== null) list.push(['store', Prisma.sql`"storeId" IN (${shopIdsWhere({ city: null, slug: store })})`]);
  return list;
}

/** Every active filter but `except`'s, AND-ed (`TRUE` when none). */
function allBut(conditions: Array<[Family, Prisma.Sql]>, except?: Family): Prisma.Sql {
  const kept = conditions.filter(([family]) => family !== except).map(([, sql]) => sql);
  return kept.length ? Prisma.join(kept, ' AND ') : Prisma.sql`TRUE`;
}

/**
 * The facets' CTEs over `matches` (every copy in stock the words match, no filter), in ONE
 * scan (grouping sets, review of the p95: five scans cost 112 ms on 20 000 books): per rayon,
 * condition and language, per shop (for the city and shop families), and the price range,
 * each counted with the other families' filters (`count(*) FILTER`), so a value the other
 * filters leave at 0 is still listed.
 */
function facetCtes(conditions: Array<[Family, Prisma.Sql]>, selectedStore: string | null): Prisma.Sql {
  const counted = (family: Family) => Prisma.sql`count(*) FILTER (WHERE ${allBut(conditions, family)})::int`;
  const priced = allBut(conditions, 'price');
  return Prisma.sql`,
        facet_rows AS (
          SELECT "rayon"::text AS "rayon", "condition"::text AS "condition", "language", "storeId",
                 GROUPING("rayon", "condition", "language", "storeId") AS "set",
                 ${counted('rayon')} AS "forRayon", ${counted('condition')} AS "forCondition",
                 ${counted('language')} AS "forLanguage", ${counted('city')} AS "forCity", ${counted('store')} AS "forStore",
                 min("priceXaf") FILTER (WHERE ${priced}) AS "priceMin", max("priceXaf") FILTER (WHERE ${priced}) AS "priceMax"
          FROM matches
          GROUP BY GROUPING SETS (("rayon"), ("condition"), ("language"), ("storeId"), ())
        ),
        -- GROUPING(...) is a bit mask, 1 for each column NOT grouped (rayon 8, condition 4, language 2, storeId 1).
        facet_values AS (
          -- A book without rayon or language (story 04-07) is its own NULL group: counted under no value.
          SELECT 'rayon' AS "family", "rayon" AS "value", "forRayon" AS "count" FROM facet_rows WHERE "set" = 7 AND "rayon" IS NOT NULL
          UNION ALL SELECT 'condition', "condition", "forCondition" FROM facet_rows WHERE "set" = 11
          UNION ALL SELECT 'language', "language", "forLanguage" FROM facet_rows WHERE "set" = 13 AND "language" IS NOT NULL
        ),
        by_store AS (SELECT "storeId", "forCity", "forStore" FROM facet_rows WHERE "set" = 14),
        -- Cities summed in SQL from every shop, so the shop list's cap never changes them (review 06-02, P2-2).
        for_city AS (SELECT "storeId", "forCity" AS "count" FROM by_store),
        for_store AS (SELECT "storeId", "forStore" AS "count" FROM by_store),
        facet_cities AS (${countsByCity(cte('for_city'))}),
        facet_shops AS (${topShops(cte('for_store'), STORE_FACET_LIMIT, selectedStore)}),
        facet_price AS (SELECT "priceMin" AS "min", "priceMax" AS "max" FROM facet_rows WHERE "set" = 15)`;
}

const FACETS_JSON = Prisma.sql`json_build_object(
          'values', (SELECT json_agg(v) FROM facet_values v),
          'cities', (SELECT json_agg(c) FROM facet_cities c),
          'shops', (SELECT json_agg(f) FROM facet_shops f),
          'storesTotal', (SELECT count(*)::int FROM by_store),
          'priceMin', (SELECT "min" FROM facet_price), 'priceMax', (SELECT "max" FROM facet_price))`;

/** Every value of a fixed list, in its order, with its count (0 when no copy has it). */
function fixed(list: readonly string[], counts: Map<string, number>): SearchFacetCountDto[] {
  return list.map((value) => ({ value, count: counts.get(value) ?? 0 }));
}

const byCountThen = <T extends { count: number }>(name: (item: T) => string) => (a: T, b: T) =>
  b.count - a.count || name(a).localeCompare(name(b), 'fr');

function toFacets(row: FacetRow, filters: SearchFilters): SearchFacetsDto {
  const values = row.values ?? [];
  const of = (family: string) => new Map(values.filter((v) => v.family === family).map((v) => [v.value, v.count]));
  const languages = of('language');
  if (filters.language !== null && !languages.has(filters.language)) languages.set(filters.language, 0);
  const cities = new Map((row.cities ?? []).map(({ city, count }) => [city, count]));
  return {
    rayons: fixed(RAYONS, of('rayon')),
    conditions: fixed(CONDITIONS, of('condition')),
    languages: [...languages].map(([value, count]) => ({ value, count })).sort(byCountThen((l) => l.value)),
    cities: fixed(CITIES, cities),
    stores: (row.shops ?? []).map(({ slug, name, count }) => ({ slug, name, count })).sort(byCountThen((s) => s.name)),
    storesTotal: row.storesTotal,
    price: row.priceMin === null || row.priceMax === null ? null : { min: row.priceMin, max: row.priceMax },
  };
}

const NO_FILTERS: SearchFilters = { rayon: null, conditions: [], priceMin: null, priceMax: null, language: null, city: null, store: null };

@Injectable()
export class SearchService {
  /** Overridable by a test, to see a stopped search answer cleanly. */
  statementTimeoutMs = SEARCH_STATEMENT_TIMEOUT_MS;
  /** The live search's own, shorter limit; overridable by a test. */
  suggestTimeoutMs = SUGGEST_STATEMENT_TIMEOUT_MS;

  constructor(private readonly prisma: PrismaService) {}

  /**
   * The copies in stock that match `query` and `filters` (rules P3, P5: one item per
   * listing, each naming its own shop), in the `sort` order: most relevant first by default,
   * ties broken by price then listing id so the order is stable. No `query` (story 06-02):
   * every book, which the controller allows only with a filter. `from` is a page number (an
   * address, `?page=`) or the cursor of the previous page (the continued list): after a
   * cursor the page starts right after that copy, so stock moving between pages leaves no
   * gap. Counts come from the same filtered set as the page, in the same statement; the
   * facets too, only for an address (a continued page keeps the first page's). Every value
   * is a bound parameter; only this file's SQL is SQL.
   */
  async search(
    query: SearchQuery | null,
    from: number | SearchCursor,
    options: { filters?: SearchFilters; sort?: SearchSort } = {},
  ): Promise<SearchResultsDto> {
    const { filters = NO_FILTERS, sort = 'relevance' } = options;
    const page = typeof from === 'number' ? from : from.page + 1;
    const offset = typeof from === 'number' ? (from - 1) * SEARCH_PAGE_SIZE : 0;
    const byEdition = query?.kind === 'isbn';
    const after =
      typeof from === 'number' ? Prisma.sql`TRUE` : afterCursor(from, byEdition);
    const withFacets = typeof from === 'number';
    const conditions = filterConditions(filters);
    const row = await this.inTimeLimit(query, (found) => this.prisma.$queryRaw<Row[]>(Prisma.sql`
        ${found},
        filtered AS (SELECT * FROM matches WHERE ${allBut(conditions)}),
        counts AS (
          SELECT count(*)::int AS "total",
                 (SELECT count(*) FROM (SELECT DISTINCT "bookId" FROM filtered) d)::int AS "books",
                 (SELECT count(*) FROM (SELECT DISTINCT "storeId" FROM filtered) d)::int AS "shops"
          FROM filtered
        ),
        page AS (
          -- One more than a page: whether it exists says if there is a next page.
          SELECT * FROM filtered
          WHERE ${after}
          ORDER BY ${pageOrder(sort, '', byEdition)}
          LIMIT ${SEARCH_PAGE_SIZE + 1} OFFSET ${offset}
        )${withFacets ? facetCtes(conditions, filters.store) : Prisma.empty}
        SELECT c."total", c."books", c."shops", ${pageItems(sort, byEdition)} AS "items",
               ${withFacets ? FACETS_JSON : Prisma.sql`NULL::json`} AS "facets"
        FROM counts c
      `));
    const items = row.items.slice(0, SEARCH_PAGE_SIZE);
    const last = items.at(-1);
    return {
      query: query?.text ?? null,
      page,
      pageSize: SEARCH_PAGE_SIZE,
      total: row.total,
      books: row.books,
      shops: row.shops,
      next:
        row.items.length > SEARCH_PAGE_SIZE && last
          ? encodeCursor({
              page,
              sort,
              rank: last.rank,
              score: last.score,
              priceXaf: last.priceXaf,
              createdMs: last.createdMs,
              listingId: last.listingId,
              scope: searchScope(query, filters),
            })
          : null,
      items: items.map(toItem),
      facets: row.facets === null ? null : toFacets(row.facets, filters),
    };
  }

  /**
   * What the live search shows while the reader types (story 06-05): the first
   * SUGGEST_SIZE copies of the full search's first page (same matches, same order), the
   * full search's `total` (so « Voir les N résultats » says what the page will show), and
   * up to SUGGEST_AUTHORS authors whose name holds every word of the query, with how many
   * books in stock and shops they have among those matches. No facets, no cursor. Under its
   * own short time limit (`suggestTimeoutMs`): asked at every pause in the typing.
   */
  async suggest(query: SearchQuery): Promise<SuggestResultsDto> {
    const statement = (found: Prisma.Sql) => this.prisma.$queryRaw<SuggestRow[]>(Prisma.sql`
        ${found},
        page AS (SELECT * FROM matches ORDER BY ${pageOrder('relevance')} LIMIT ${SUGGEST_SIZE}),
        authors AS (
          -- The match was decided once per book ("authorMatch"); only its copies are joined back.
          SELECT b."author" AS "name", count(DISTINCT m."bookId")::int AS "books", count(DISTINCT m."storeId")::int AS "shops"
          FROM matches m
          JOIN "Book" b ON b."id" = m."bookId"
          WHERE m."authorMatch"
          GROUP BY b."author"
          ORDER BY "books" DESC, "shops" DESC, b."author"
          LIMIT ${SUGGEST_AUTHORS}
        )
        SELECT (SELECT count(*) FROM matches)::int AS "total", ${pageItems('relevance', query.kind === 'isbn')} AS "items",
          COALESCE((SELECT json_agg(a ORDER BY a."books" DESC, a."shops" DESC, a."name") FROM authors a), '[]'::json) AS "authors"
      `);
    const row = await this.inTimeLimit(query, statement, { timeoutMs: this.suggestTimeoutMs, authorMatch: true });
    return { query: query.text, total: row.total, items: row.items.map(toItem), authors: row.authors };
  }

  /**
   * Runs `statement` — which starts with the CTEs `ranked`, `found` and `matches` (every
   * copy in stock that matches, narrow) handed to it — in one transaction with the search's
   * time limit (`timeoutMs`, the full search's by default), and answers its one row. With
   * `authorMatch`, every book and copy also carries `authorMatch` (`authorMatches`, decided
   * once per book). A statement Postgres stopped is `SEARCH_TOO_SLOW`.
   */
  private async inTimeLimit<T>(
    query: SearchQuery | null,
    statement: (found: Prisma.Sql) => Prisma.PrismaPromise<T[]>,
    options: { timeoutMs?: number; authorMatch?: boolean } = {},
  ): Promise<T> {
    const { timeoutMs = this.statementTimeoutMs, authorMatch = false } = options;
    try {
      const normalised = await this.normalise(query);
      const author = authorMatch && query !== null ? Prisma.sql`, ${authorMatches(query, normalised)} AS "authorMatch"` : Prisma.empty;
      const carried = authorMatch ? Prisma.sql`, r."authorMatch"` : Prisma.empty;
      const found = Prisma.sql`
        WITH ranked AS (
          -- Books first, so the text is matched once per book, not once per copy.
          SELECT b."id", b."searchText", b."rayon", b."language", ${rank(query, normalised)} AS "rank"${author}
          FROM "Book" b
          WHERE ${matches(query, normalised)}
        ), found AS (
          SELECT r."id", r."rank", r."rayon", r."language", ${score(query, normalised)} AS "score"${carried} FROM ranked r
        ),
        -- Narrow: ids, price, rank and the filtered columns are all that counting, filtering and ordering need.
        ${
          query?.kind === 'isbn'
            ? // An ISBN: the work's copies, each ranked by its edition (editionRank).
              Prisma.sql`copies AS (${inStockCopies(cte('found'), Prisma.sql`f."score", f."rayon", f."language"`)}),
        matches AS (
          SELECT c."listingId", c."priceXaf", c."bookId", c."editionId", c."storeId", c."condition", c."createdAt",
                 ${editionRank(query.digits)} AS "rank", c."score", c."rayon", c."language"${authorMatch ? Prisma.sql`, FALSE AS "authorMatch"` : Prisma.empty}
          FROM copies c
        )`
            : Prisma.sql`matches AS (${inStockCopies(cte('found'), Prisma.sql`f."rank", f."score", f."rayon", f."language"${authorMatch ? Prisma.sql`, f."authorMatch"` : Prisma.empty}`)})`
        }`;
      // The limit and the search in one transaction (`SET LOCAL` lasts until its end), sent as
      // a batch: an interactive transaction doubled the p95 under load (measured, Decisions).
      const [, rows] = await this.prisma.$transaction([
        this.prisma
          .$executeRaw`SELECT set_config('statement_timeout', ${String(timeoutMs)}, true)`,
        statement(found),
      ]);
      return rows[0]!;
    } catch (error) {
      if (stoppedByTimeout(error))
        throw new ApiError(
          HttpStatus.SERVICE_UNAVAILABLE,
          'SEARCH_TOO_SLOW',
          'La recherche a pris trop de temps. Essayez des mots plus précis.',
        );
      throw error;
    }
  }

  private normalise(query: SearchQuery | null): Promise<Normalised> {
    return normaliseQuery(this.prisma, query);
  }
}

/** One round trip so the words are normalised by the SQL function the index uses, not by a JS copy of it. */
export async function normaliseQuery(prisma: Pick<PrismaService, '$queryRaw'>, query: SearchQuery | null): Promise<Normalised> {
  if (query === null) return { text: '', words: [] };
  if (query.kind === 'isbn') return { text: query.text, words: [] };
  const values = [query.text, ...query.words];
  const rows = await prisma.$queryRaw<Array<{ normalised: string[] }>>(
    Prisma.sql`SELECT ARRAY[${Prisma.join(values.map((value) => Prisma.sql`public.binah_normalise(${value})`))}]::text[] AS "normalised"`,
  );
  const [text = '', ...words] = rows[0]!.normalised;
  return { text, words };
}

/**
 * The copies after the cursor's, in the page order (rank up, score down, price up, id up):
 * the order is total (the listing id breaks every tie), so nothing is seen twice or skipped.
 */
function afterCursor(cursor: SearchCursor, byEdition = false): Prisma.Sql {
  const { sort, rank: r } = cursor;
  const within = afterWithinRank(cursor);
  // An ISBN search reads every order by rank first (pageOrder's `byEdition`).
  return byEdition && sort !== 'relevance' ? Prisma.sql`("rank" > ${r} OR ("rank" = ${r} AND ${within}))` : within;
}

function afterWithinRank(cursor: SearchCursor): Prisma.Sql {
  const { sort, rank: r, score: s, priceXaf: p, createdMs: c, listingId: id } = cursor;
  // The other orders, as pageOrder writes them: one key, then the listing id.
  if (sort === 'price-asc') return Prisma.sql`("priceXaf", "listingId") > (${p}::int, ${id}::uuid)`;
  if (sort === 'price-desc') return Prisma.sql`("priceXaf" < ${p}::int OR ("priceXaf" = ${p}::int AND "listingId" > ${id}::uuid))`;
  if (sort === 'newest') {
    // `createdAt` is a timestamp(3): the cursor's whole milliseconds give it back exactly.
    const at = Prisma.sql`('epoch'::timestamp + ${c}::bigint * interval '1 millisecond')`;
    return Prisma.sql`("createdAt" < ${at} OR ("createdAt" = ${at} AND "listingId" > ${id}::uuid))`;
  }
  return Prisma.sql`("rank" > ${r}
    OR ("rank" = ${r} AND ("score" < ${s}::float8
      OR ("score" = ${s}::float8 AND ("priceXaf", "listingId") > (${p}::int, ${id}::uuid)))))`;
}

/** Postgres stopped the statement at `statement_timeout` (SQLSTATE 57014), however Prisma wraps it. */
export function stoppedByTimeout(error: unknown): boolean {
  const seen = new Set<unknown>();
  for (let e: unknown = error; e && typeof e === 'object' && !seen.has(e); e = (e as { cause?: unknown }).cause) {
    seen.add(e);
    const { code, originalCode, message } = e as { code?: unknown; originalCode?: unknown; message?: unknown };
    const texts = [code, originalCode, message].filter((value): value is string => typeof value === 'string');
    if (texts.some((text) => /57014|statement timeout/i.test(text))) return true;
  }
  return false;
}
