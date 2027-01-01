import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { conditionMask, enumBit, enumPosition, keptOffers, keptWorks, languageCounts, pageOffers, pageSummaries, shopsOfOffers, stockGroups } from './book-stock-summary.js';
import { cardPicture, cardPictureIsCover, copyDetails, countedCopiesOf, cte, type CteName, editionCovers, inStockCopies, pageLanguages, shopIdsWhere, topShops } from './in-stock-copies.js';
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
import type { BookCardDto, CopyResultsDto, SearchFacetCountDto, SearchFacetsDto, SearchItemDto, SearchResultsDto, SuggestResultsDto } from './search.dto.js';
import { aliasIsFull, aliasIsLive, aliasLinkHolds, aliasShopsOf } from './title-aliases/title-aliases.js';
import { workHead } from './works.js';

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
export function wordMatches(word: string, column: Prisma.Sql = SEARCH_TEXT): Prisma.Sql {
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
      list.map((pattern) => Prisma.sql`${column} LIKE ${pattern}`),
      ' OR ',
    )})`;
  const anchors = length <= PREFIX_MAX_LENGTH ? [] : oneEditAnchors(word);
  if (anchors.length === 0) return anyOf(patterns);
  // A typo-tolerant word: the two anchors first (two LIKEs per book, index-servable), the
  // ~4n one-edit variants only on the books that kept one (review round 2: 30 LIKEs per
  // book on every search was the cost).
  return Prisma.sql`(${anyOf(anchors.map((anchor) => `%${anchor}%`))} AND ${anyOf(patterns)})`;
}

/**
 * The same answer as `wordMatches`, for the few rows of one page (`whyFound`): one array per word, not a
 * LIKE and a parameter per pattern. No index is wanted there, and the anchors only spare LIKEs (every
 * pattern holds one of them).
 */
export function wordMatchesFew(word: string, column: Prisma.Sql): Prisma.Sql {
  const patterns =
    Array.from(word).length <= PREFIX_MAX_LENGTH
      ? WORD_STARTS.map((start) => `${start}${escapeLike(word)}%`)
      : oneEditPatterns(word).map((pattern) => `%${pattern}%`);
  return Prisma.sql`${column} LIKE ANY (${patterns}::text[])`;
}

/** No query (story 06-02: a filter alone): every book. Read from `b` (Book); the sellers' edition search (story 04-02) reads it too. */
export function matches(query: SearchQuery | null, normalised: Normalised): Prisma.Sql {
  if (query === null) return Prisma.sql`TRUE`;
  if (query.kind === 'isbn')
    return Prisma.sql`${SEARCH_TEXT} LIKE ${`%${query.digits}%`}`;
  const words = normalised.words.filter((word) => word.length > 0);
  if (words.length === 0) return Prisma.sql`FALSE`;
  return Prisma.join(words.map((word) => wordMatches(word)), ' AND ');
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
 * The book's other titles that match (story 15-03), best first per book, as the CTE `alias_best`:
 * its tier (0 the whole title, 1 the query inside it, 3 every word, a typo allowed), whether it is
 * weak, its title and language. A title one shop typed alone is weak: found only when it holds the
 * query as typed (no typo, no word order of its own); a title from an open source, a link that holds
 * (`aliasLinkHolds`) or two shops is full weight and matched like the book's own text (`aliasIsFull`). Only a
 * live title matches (`aliasIsLive`: not removed, and vouched for by a published copy, a link or a
 * source; never in its own book's language). Words only: an ISBN has no title.
 */
function aliasCtes(normalised: Normalised): Prisma.Sql {
  const inside = `%${escapeLike(normalised.text)}%`;
  const words = normalised.words.filter((word) => word.length > 0);
  const title = Prisma.sql`a."searchTitle"`;
  const allWords = words.length === 0 ? Prisma.sql`FALSE` : Prisma.join(words.map((word) => wordMatches(word, title)), ' AND ');
  const vouching = { shops: Prisma.sql`COALESCE(v."shops", 0)`, linked: Prisma.sql`a."linked"`, otherLanguage: Prisma.sql`a."otherLanguage"` };
  // The titles that hold the words first (the trigram index), materialised: only those few are
  // then asked who vouches for them, never every alias of the catalogue; their book's language and
  // whether their link holds read once each, here (review round 2: the rules use both twice).
  return Prisma.sql`alias_text AS MATERIALIZED (
          SELECT a."id", a."bookId", a."title", a."language", a."searchTitle", a."source", a."linkedBookId", a."removedAt",
            a."language" IS DISTINCT FROM ob."language" AS "otherLanguage", ${aliasLinkHolds('a')} AS "linked"
          FROM "BookTitleAlias" a JOIN "Book" ob ON ob."id" = a."bookId"
          WHERE a."removedAt" IS NULL AND (${title} LIKE ${inside} OR ${allWords})
        ),
        alias_shops AS (${aliasShopsOf('alias_text')}),
        alias_hits AS (
          SELECT a."bookId", a."title", a."language", a."searchTitle",
            NOT ${aliasIsFull('a', vouching)} AS "weak"
          FROM alias_text a LEFT JOIN alias_shops v ON v."aliasId" = a."id"
          WHERE ${aliasIsLive('a', vouching)}
        ),
        alias_best AS (
          SELECT DISTINCT ON (h."bookId") h."bookId", h."title", h."language", h."searchTitle", h."weak",
            CASE WHEN h."searchTitle" = ${normalised.text} THEN 0 WHEN h."searchTitle" LIKE ${inside} THEN 1 ELSE 3 END AS "tier"
          FROM alias_hits h
          WHERE h."searchTitle" LIKE ${inside} OR NOT h."weak"
          ORDER BY h."bookId", "tier", h."weak", h."title"
        ),`;
}

/**
 * The book's place in the relevance order (story 15-03), one integer from 0 to 15, smaller first:
 * the tier of its best match (own title or author, else another title) × 4, then 2 when that best
 * match is a weak title (at an equal tier, a title one shop typed comes after a book's own title;
 * a weak title counts as tier 2 at best, so after the books matched by their author),
 * then 1 when the reader's page is in another language than the book (`lang`; none, no difference).
 * Reads `ranked`'s "ownTier" (4: its own text does not match) and `alias_best`.
 */
function compositeRank(lang: string | null): Prisma.Sql {
  // A weak title never ranks better than tier 2 (review round 3): a title one shop typed alone
  // (an author's name stuffed in, say) comes after the books that author really wrote.
  const aliasTier = Prisma.sql`CASE WHEN r."aliasWeak" THEN GREATEST(r."aliasTier", 2) ELSE r."aliasTier" END`;
  const tier = Prisma.sql`LEAST(r."ownTier", COALESCE(${aliasTier}, 4))`;
  const weak = Prisma.sql`CASE WHEN ${aliasTier} < r."ownTier" AND r."aliasWeak" THEN 2 ELSE 0 END`;
  const elsewhere = lang === null ? Prisma.sql`0` : Prisma.sql`CASE WHEN r."language" IS NOT NULL AND r."language" <> ${lang} THEN 1 ELSE 0 END`;
  return Prisma.sql`(${tier} * 4 + ${weak} + ${elsewhere})`;
}

/**
 * Closeness to the whole query, to order books of the same rank (never a filter). Only the
 * books found through a typo (tier 3) need it: a book whose title or author contains the
 * query scores 1 anyway, and skipping `word_similarity` there saves most of a broad search's
 * time (review round 2: ~40 % on 6 000 matching books). Found through another title, that
 * title is compared. Reads the tiers `ranked` computed once.
 */
function score(query: SearchQuery | null, normalised: Normalised): Prisma.Sql {
  if (query === null || query.kind === 'isbn') return Prisma.sql`0::float8`;
  return Prisma.sql`CASE WHEN LEAST(r."ownTier", COALESCE(r."aliasTier", 4)) < 3 THEN 1::float8
    WHEN r."aliasTier" < r."ownTier" THEN word_similarity(${normalised.text}, r."aliasText")
    ELSE word_similarity(${normalised.text}, r."searchText") END`;
}

type Row = {
  total: number;
  shops: number;
  facets: FacetRow | null;
  items: CardRow[];
};

/** A book of the page as the statement answers it: its card, and its sort keys for the cursor. */
type CardRow = {
  /** The work (story 15-11): the id of its oldest printing. */
  workId: string;
  rank: number;
  score: number;
  minPriceXaf: number;
  shopsCount: number;
  /** Only for the `newest` order, the only one that reads it (review P3-2); null otherwise. */
  newestMs: number | null;
  slug: string;
  title: string;
  author: string;
  photoUrl: string | null;
  /** The language of the printing shown (story 15-12); null: not given. */
  titleLanguage: string | null;
  /** The other title the book was found by, in another language than the book's (story 15-03, or the book's other title, 15-12); null otherwise. */
  matchedAlias: { title: string; language: string } | null;
  photoIsCover: boolean;
  /** The languages of the counted copies (story 15-11), in no order. */
  languages: string[];
};

type SuggestRow = {
  total: number;
  items: CardRow[];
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
 * The books' order (story 04-10: one item per book, story 15-11: per work), each made total by the work's id:
 * relevance (rank, closeness, then the lowest price), the lowest price up or down, or the
 * newest copy's publication first. Read from `prefix` (`p.`) or unqualified, on the columns of
 * `books`. A fixed text per sort, never a value.
 */
function pageOrder(sort: SearchSort, prefix: '' | 'p.' = '', keys: SortKeys = BOOK_KEYS): Prisma.Sql {
  const { price, newest, id } = keys;
  const order: Record<SearchSort, string[]> = {
    relevance: ['"rank"', '"score" DESC', `"${price}"`],
    'price-asc': [`"${price}"`],
    'price-desc': [`"${price}" DESC`],
    newest: [`"${newest}" DESC`],
  };
  return Prisma.raw([...order[sort], `"${id}"`].map((key) => `${prefix}${key}`).join(', '));
}

/** The columns a list is sorted on: its price, its publication, its id (the order made total). */
type SortKeys = { price: string; newest: string; id: string };
/** The books of the search (story 04-10): the lowest price, the newest copy, the work (story 15-11). */
const BOOK_KEYS: SortKeys = { price: 'minPriceXaf', newest: 'newestAt', id: 'workId' };
/** A shop's copies: the copy's own price, publication and listing id. */
const COPY_KEYS: SortKeys = { price: 'priceXaf', newest: 'createdAt', id: 'listingId' };

/**
 * The CTEs `book_rows`, `book_store` and `book_language` (with facets) and `books` over `copies`
 * (every copy in stock of the works the words match, `flagged`), with `conditions` the active
 * filters over its flags. Grouped per work (story 15-11: one book, all its printings), per (work,
 * shop) and per (work, language), each copy read once, every count a plain hashed grouping (no
 * `count(DISTINCT)`, no second pass over a filtered copy set: both cost the p95, measured on 20 000
 * books):
 * - `book_rows`: per work, its `rank` and `score` (the work's own), `kept` (a copy passes every
 *   filter), and over those copies `minPriceXaf` and, for the `newest` order only, `newestAt` (its
 *   newest copy's publication; NULL in every other order, which never reads it: review P3-2);
 *   with `withFacets`, its `rayon`, whether a copy passes every filter but the rayon's (`forRayon`),
 *   and the price range of every filter but the price's; and per condition and per city a bit set
 *   when a copy of that value passes the other families' filters (`conditionBits`, `cityBits`, a
 *   value's bit is its place in the list). MATERIALIZED: the total and the page both read it, and
 *   the live search would group the copies twice;
 * - with `withFacets`, `book_store`: per (work, shop), `forStore`, and `kept` (a copy passes
 *   every filter), from which the shops of the whole search are counted (`by_store`); and
 *   `book_language`: per (work, language), `forLanguage` (a copy of that language passes every
 *   other filter): a work counts once under each language it can be bought in;
 * - `books`: the kept works (story 04-10: one with no copy kept is no row, never a card at
 *   zero). Their shops are counted for the page's works only (`pageCtes`).
 * A work's own columns (`rank`, `score`, `rayon`: one value per work) are grouping keys, not
 * aggregates: no per-copy aggregate state for them (story 05-06: 20 000 rows grouped per book
 * held 8.9 MB of `min(text)` state, a third of the grouping's time).
 */
function bookCtes(conditions: Array<[Family, Prisma.Sql]>, withFacets: boolean, sort: SearchSort): Prisma.Sql {
  const all = allBut(conditions);
  const newestAt = sort === 'newest' ? Prisma.sql`max("createdAt") FILTER (WHERE ${all})` : Prisma.sql`NULL::timestamp(3)`;
  const priced = allBut(conditions, 'price');
  // Per condition and per city, one bit per value (its place in the list): a copy of that value
  // passes the other families' filters. One integer aggregate, not one per value (the p95).
  // On the enum itself (`type`), not its text: a comparison per row instead of a cast.
  const perValue = (column: string, values: readonly string[], family: Family, name: string, type: Prisma.Sql) =>
    Prisma.sql`, bit_or(CASE WHEN ${allBut(conditions, family)} THEN CASE ${Prisma.raw(`"${column}"`)} ${Prisma.join(
      values.map((value, i) => Prisma.sql`WHEN ${value}::${type} THEN ${1 << i}::int`),
      ' ',
    )} END ELSE 0 END) AS ${Prisma.raw(`"${name}"`)}`;
  const bookFacets = withFacets
    ? Prisma.sql`, "rayon"::text AS "rayon",
                 bool_or(${allBut(conditions, 'rayon')}) AS "forRayon",
                 min("priceXaf") FILTER (WHERE ${priced}) AS "priceMin", max("priceXaf") FILTER (WHERE ${priced}) AS "priceMax"
                 ${perValue('condition', CONDITIONS, 'condition', 'conditionBits', Prisma.sql`"BookCondition"`)}${perValue('city', CITIES, 'city', 'cityBits', Prisma.sql`text`)}`
    : Prisma.empty;
  const storeFacets = withFacets ? Prisma.sql`, bool_or(${allBut(conditions, 'store')}) AS "forStore", bool_or(${all}) AS "kept"` : Prisma.empty;
  return Prisma.sql`book_rows AS MATERIALIZED (
          SELECT "workId", "rank", "score", bool_or(${all}) AS "kept",
                 min("priceXaf") FILTER (WHERE ${all}) AS "minPriceXaf", ${newestAt} AS "newestAt"${bookFacets}
          FROM copies GROUP BY "workId", "rank", "score", "rayon"
        ),
${withFacets ? Prisma.sql`book_store AS (
          SELECT "workId", "storeId"${storeFacets}
          FROM copies GROUP BY "workId", "storeId"
        ),
        book_language AS (
          SELECT "workId", "language", bool_or(${allBut(conditions, 'language')}) AS "forLanguage"
          FROM copies WHERE "language" IS NOT NULL GROUP BY "workId", "language"
        ),` : Prisma.empty}
        books AS NOT MATERIALIZED (SELECT "workId", "rank", "score", "minPriceXaf", "newestAt" FROM book_rows WHERE "kept")`;
}

/**
 * The CTE `heads`: the printing each work of the CTE `page` (`workId`) is shown as, the first of
 * `headLanguages` it has, else its oldest (story 15-11, `workHead`): its title, author and address,
 * and the language its cover follows (story 15-14). Read once for the page.
 */
export function pageHeads(headLanguages: ReadonlyArray<string | null>): Prisma.Sql {
  return Prisma.sql`heads AS MATERIALIZED (
          SELECT w."workId", h.* FROM page w CROSS JOIN LATERAL (${workHead(Prisma.sql`w."workId"`, headLanguages)}) h
        )`;
}

/**
 * The works of the CTE `page` (from `books`) as cards, in the page order, as one JSON array
 * (`[]` when empty). Title, author and address: of the work's printing in `heads` (`pageHeads`). The
 * picture is `cardPicture` (story 15-01): the edition cover of the work's cheapest copy among
 * `copies` that has one, those in the title's language first (`page_covers`), else
 * the own picture of its cheapest copy (then the oldest, then by id): only the page's works are
 * read for it. `query` (with its `normalised` words): what says why a work was found, when the title
 * shown is not what was typed (`whyFound`, `found`'s "matchedTitle").
 */
function pageItems(sort: SearchSort, query: SearchQuery | null, normalised: Normalised): Prisma.Sql {
  const words = hasWords(query);
  // The title the work was found by (story 15-03), from `found`, for a work of one printing; of a
  // work of several (story 15-12: perhaps two titles) from `why`; none without a query.
  const json = (row: string) => Prisma.sql`json_build_object('title', ${Prisma.raw(row)}."matchedTitle", 'language', ${Prisma.raw(row)}."matchedLanguage")`;
  const one = words ? Prisma.sql`WHEN NOT f."several" AND f."matchedTitle" IS NOT NULL THEN ${json('f')}` : Prisma.empty;
  const alias = query === null ? Prisma.sql`NULL` : Prisma.sql`CASE WHEN why."matchedTitle" IS NOT NULL THEN ${json('why')} ${one} END`;
  // The page's works of several printings, read once from `scored` (few).
  const pageScored = query === null ? Prisma.empty : Prisma.sql`WITH page_scored AS MATERIALIZED (
              SELECT s."id", s."workId", s."language", s."ownTier", s."aliasTier", s."aliasTitle", s."aliasLanguage", s."aliasText"
              FROM scored s WHERE s."several" AND s."workId" IN (SELECT "workId" FROM page))`;
  return Prisma.sql`COALESCE((
            ${pageScored}
            SELECT json_agg(json_build_object(
                'workId', p."workId", 'rank', p."rank", 'score', p."score",
                'minPriceXaf', p."minPriceXaf", 'shopsCount', ps."shopsCount",
                'newestMs', (extract(epoch FROM p."newestAt") * 1000)::bigint,
                 'slug', b."slug", 'title', b."title", 'author', b."author", 'photoUrl', ${cardPicture('ec', 'd')}, 'photoIsCover', ${cardPictureIsCover('ec')},
                 'titleLanguage', b."language", 'languages', COALESCE(pl."languages", '{}'), 'matchedAlias', ${alias})
              ORDER BY ${pageOrder(sort, 'p.')})
            FROM page p
            JOIN heads b ON b."workId" = p."workId"
            JOIN page_shops ps ON ps."workId" = p."workId"${words ? Prisma.sql`
            LEFT JOIN found f ON f."workId" = p."workId"` : Prisma.empty}${query === null ? Prisma.empty : Prisma.sql`
            LEFT JOIN LATERAL (${whyFound(query, normalised)}) why ON TRUE`}
            LEFT JOIN cover cv ON cv."workId" = p."workId"
            LEFT JOIN cover_details d ON d."listingId" = cv."listingId"
            LEFT JOIN page_covers ec ON ec."workId" = p."workId"
            LEFT JOIN page_languages pl ON pl."workId" = p."workId"
          ), '[]'::json)`;
}

/**
 * Why a work of several printings (read from `page_scored`, its page `p` and its shown printing `b`)
 * was found, when the title shown is not what was typed (story 15-12): the other title of a printing
 * whose own title matched (any, for an ISBN), else a matching alias in another language than its
 * printing's, better than every match of the shown title's printings by their own text. No row: the
 * title shown says it, or an author's or publisher's name did.
 */
function whyFound(query: SearchQuery, normalised: Normalised): Prisma.Sql {
  const words = normalised.words.filter((word) => word.length > 0);
  const title = Prisma.sql`q."searchTitle"`;
  // The words the author matches are left aside (« houseboy oyono » says why); the others, one at least, are the title's.
  const byAuthor = words.map((word) => wordMatchesFew(word, Prisma.sql`q."searchAuthor"`));
  const titled =
    query.kind === 'isbn'
      ? Prisma.sql`TRUE`
      : words.length === 0
        ? Prisma.sql`FALSE`
        : Prisma.sql`${Prisma.join(words.map((word, i) => Prisma.sql`(${byAuthor[i]!} OR ${wordMatchesFew(word, title)})`), ' AND ')}
            AND NOT (${Prisma.join(byAuthor, ' AND ')})`;
  return Prisma.sql`SELECT x."matchedTitle", x."matchedLanguage"
              FROM (
                SELECT q."title" AS "matchedTitle", q."language" AS "matchedLanguage", s."ownTier" AS "tier", 0 AS "kind", s."id"
                FROM page_scored s JOIN "Book" q ON q."id" = s."id"
                WHERE s."workId" = p."workId"
                  -- A CASE: the planner estimates none of its patterns (a third of the planning of a six-word search).
                  AND CASE WHEN q."workKey" IS DISTINCT FROM b."workKey" AND q."language" IS NOT NULL THEN ${titled} ELSE FALSE END
                UNION ALL
                SELECT s."aliasTitle", s."aliasLanguage", s."aliasTier", 1, s."id"
                FROM page_scored s
                WHERE s."workId" = p."workId" AND s."aliasTier" IS NOT NULL AND s."aliasLanguage" IS DISTINCT FROM s."language" AND s."aliasText" <> b."searchTitle"
              ) x
              WHERE x."tier" < COALESCE((
                SELECT min(s."ownTier") FROM page_scored s JOIN "Book" q ON q."id" = s."id"
                WHERE s."workId" = p."workId" AND q."workKey" IS NOT DISTINCT FROM b."workKey"), 4)
              ORDER BY x."tier", x."kind", x."id"
              LIMIT 1`;
}

/**
 * The CTEs over the page's works (`page`, at most `size`): `page_copies`, their copies that pass
 * `kept`; `cover`, each work's cheapest of those (then the oldest, then by id), whose photo the
 * card shows; `cover_details`, what a reader sees of those cover copies (their photo), read once;
 * `page_shops`, each work's distinct shops among them (a shop selling two languages once);
 * `page_languages`, their languages. Read for the page only.
 *
 * `cover_details` is MATERIALIZED: joined inline, the planner nests it under the page and the
 * covers when the tables have no statistics yet (a fresh database, CI's first test file), and
 * reads it again for every pair (25 × 25 × its own join: 2 s, `SEARCH_TOO_SLOW`). Once, it is
 * 25 rows whatever the plan.
 */
function pageCtes(kept: Prisma.Sql, size: number): Prisma.Sql {
  return Prisma.sql`page_copies AS (
          SELECT c."workId", c."listingId", c."storeId", c."priceXaf", c."createdAt", c."language"
          FROM copies c
          WHERE c."workId" IN (SELECT "workId" FROM page) AND ${kept}
        ),
        cover AS (
          SELECT DISTINCT ON (c."workId") c."workId", c."listingId"
          FROM page_copies c
          ORDER BY c."workId", c."priceXaf", c."createdAt", c."listingId"
          LIMIT ${size}
        ),
        cover_details AS MATERIALIZED (${copyDetails(cte('cover'))}),
        page_covers AS MATERIALIZED (${editionCovers(cte('page_copies'), cte('heads'))}),
        page_shops AS (SELECT "workId", count(DISTINCT "storeId")::int AS "shopsCount" FROM page_copies GROUP BY "workId"),
        ${pageLanguages(cte('page_copies'))}`;
}

/** A copy of a shop's list as the statement answers it: its item, and its sort keys for the cursor. */
type CopyListRow = {
  total: number;
  items: Array<{
    rank: number;
    score: number;
    listingId: string;
    priceXaf: number;
    createdMs: number;
    condition: SearchItemDto['condition'];
    photoUrl: string | null;
    photoIsCover: boolean;
    bookSlug: string;
    title: string;
    author: string;
    storeSlug: string;
    storeName: string;
    district: string;
  }>;
};

function toCopyItem(row: CopyListRow['items'][number]): SearchItemDto {
  return {
    listingId: row.listingId,
    book: { slug: row.bookSlug, title: row.title, author: row.author },
    store: { slug: row.storeSlug, name: row.storeName, district: row.district },
    condition: row.condition,
    ...copyPicture(row),
    priceXaf: row.priceXaf,
  };
}

/** A copy's picture as a reader may see it, and whether it is its edition's cover (story 15-01, review P2-4). */
export function copyPicture(row: { photoUrl: string | null; photoIsCover: boolean }): Pick<SearchItemDto, 'photoUrl' | 'photoIsCover'> {
  const photoUrl = allowedPhotoUrl(row.photoUrl);
  return { photoUrl, photoIsCover: photoUrl !== null && row.photoIsCover };
}

export function toCard(
  row: Pick<CardRow, 'slug' | 'title' | 'author' | 'photoUrl' | 'photoIsCover' | 'shopsCount' | 'minPriceXaf'> & Partial<Pick<CardRow, 'matchedAlias' | 'languages' | 'titleLanguage'>>,
): BookCardDto {
  const photoUrl = allowedPhotoUrl(row.photoUrl);
  return {
    slug: row.slug,
    title: row.title,
    author: row.author,
    photoUrl,
    photoIsCover: photoUrl !== null && row.photoIsCover,
    shopsCount: row.shopsCount,
    minPriceXaf: row.minPriceXaf,
    languages: row.languages ?? [],
    titleLanguage: row.titleLanguage ?? null,
    matchedAlias: row.matchedAlias ?? null,
  };
}

/** A card of one book, its languages in order: the page's first, then by code (story 15-11). */
export function toSearchCard(row: Parameters<typeof toCard>[0], lang: string | null): BookCardDto {
  return toCard({ ...row, languages: [...(row.languages ?? [])].sort((a, b) => Number(b === lang) - Number(a === lang) || a.localeCompare(b)) });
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

/**
 * The CTE `copies`: the copies of `matches`, each active filter evaluated ONCE per copy as a
 * boolean column (`f_<family>`), so the groupings that test a family's filters many times
 * (`bool_or` per family) read a column instead of a subquery (the shop filters) each time.
 * Answers it and the filters rewritten over those columns. No filter: `matches` as it is.
 */
function flagged(conditions: Array<[Family, Prisma.Sql]>, withCity = false): { cte: Prisma.Sql; flags: Array<[Family, Prisma.Sql]> } {
  // With `withCity` (the facets), each copy also carries its shop's city, from `city_shops`.
  const city = withCity ? Prisma.sql`, cs."city"` : Prisma.empty;
  const join = withCity ? Prisma.sql` LEFT JOIN city_shops cs ON cs."id" = m."storeId"` : Prisma.empty;
  const shops = withCity ? Prisma.sql`city_shops AS (${cityShops()}),
        ` : Prisma.empty;
  if (conditions.length === 0 && !withCity) return { cte: Prisma.sql`copies AS NOT MATERIALIZED (SELECT * FROM matches)`, flags: [] };
  const columns = conditions.map(([family, sql]) => Prisma.sql`, (${sql}) AS ${Prisma.raw(`"f_${family}"`)}`);
  return {
    cte: Prisma.sql`${shops}copies AS (SELECT m.*${city}${columns.length ? Prisma.join(columns, '') : Prisma.empty} FROM matches m${join})`,
    flags: conditions.map(([family]) => [family, Prisma.raw(`"f_${family}"`)]),
  };
}

/** Every approved shop's id with its city (as text), one row each, through the seam's `shopIdsWhere`. */
function cityShops(): Prisma.Sql {
  return Prisma.join(
    CITIES.map((city) => Prisma.sql`SELECT ${city}::text AS "city", x."id" FROM (${shopIdsWhere({ city, slug: null })}) x`),
    ' UNION ALL ',
  );
}

/** Every active filter but `except`'s, AND-ed (`TRUE` when none). */
function allBut(conditions: Array<[Family, Prisma.Sql]>, except?: Family): Prisma.Sql {
  const kept = conditions.filter(([family]) => family !== except).map(([, sql]) => sql);
  return kept.length ? Prisma.join(kept, ' AND ') : Prisma.sql`TRUE`;
}

/**
 * The facets' CTEs (story 04-10: each counted in BOOKS), from `book_rows` and `book_store`
 * (`bookCtes` with facets): for each value, the books with a copy of that value that passes the
 * OTHER families' filters, so a value the other filters leave at 0 is still listed. Rayons,
 * conditions, cities and the price range in one pass (`book_counts`); a book in two shops of one
 * city counts once (its city bit). The price range: of the copies passing every filter but the price's.
 *
 * `book_rows` is first grouped on the columns the facets read (`facet_groups`: a few dozen groups,
 * one aggregate per work), and every count is summed over those groups: the 19 filtered counts then
 * read a few dozen rows, not every work each (20 000 books: 13 ms to 6). The languages' counts read
 * their own rows (`facet_languages`, story 15-11: a work counts under each of its languages).
 *
 * `summary` (story 05-06, `summaryPath`): its own `facet_groups` (same columns, bits at their enum
 * position: `summaryBit`), `by_store` defined by the path, and its own `price` when given.
 */
function facetCtes(selectedStore: string | null, summary?: SummaryFacets): Prisma.Sql {
  const bits = summary ? summaryBit : readerBit;
  // Each fixed value's count of books, from its bit (`bookCtes`) or its column, summed over facet_groups.
  const counted = (values: readonly string[], key: (value: string, i: number) => Prisma.Sql, prefix: string) =>
    values.map((value, i) => Prisma.sql`COALESCE(sum("books") FILTER (WHERE ${key(value, i)}), 0)::int AS ${Prisma.raw(`"${prefix}${i}"`)}`);
  const bit = (column: 'conditionBits' | 'cityBits') => (value: string, i: number) => Prisma.sql`${Prisma.raw(`"${column}"`)} & ${bits(column, value, i)} <> 0`;
  const unfold = (family: string, values: readonly string[], prefix: string) => Prisma.sql`
          SELECT ${family} AS "family", v."value", v."count"
          FROM book_counts t
          CROSS JOIN LATERAL (VALUES ${Prisma.join(values.map((value, i) => Prisma.sql`(${value}::text, ${Prisma.raw(`t."${prefix}${i}"`)})`), ', ')}) v("value", "count")`;
  return Prisma.sql`,
        facet_groups AS (${
          summary?.groups ??
          Prisma.sql`
          SELECT "rayon", "forRayon", "conditionBits", "cityBits",
                 count(*) AS "books", min("priceMin") AS "priceMin", max("priceMax") AS "priceMax"
          FROM book_rows GROUP BY "rayon", "forRayon", "conditionBits", "cityBits"`
        }),
        book_counts AS (
          SELECT ${Prisma.join(
            [
              ...counted(RAYONS, (value) => Prisma.sql`"forRayon" AND "rayon" = ${value}`, 'r'),
              ...counted(CONDITIONS, bit('conditionBits'), 'k'),
              ...counted(CITIES, bit('cityBits'), 'c'),
            ],
            ', ',
          )}, min("priceMin") AS "min", max("priceMax") AS "max"
          FROM facet_groups
        ),
        facet_languages AS (${
          summary?.languages ??
          Prisma.sql`SELECT "language" AS "value", count(*) FILTER (WHERE "forLanguage")::int AS "count" FROM book_language GROUP BY "language"`
        }),
        facet_values AS (
          -- A book without rayon or language (story 04-07) is counted under no value.
          ${unfold('rayon', RAYONS, 'r')}
          UNION ALL SELECT 'language', "value", "count" FROM facet_languages
          UNION ALL ${unfold('condition', CONDITIONS, 'k')}
        ),
        ${summary ? Prisma.empty : Prisma.sql`by_store AS (SELECT "storeId", count(*) FILTER (WHERE "forStore")::int AS "count", bool_or("kept") AS "kept" FROM book_store GROUP BY "storeId"),`}
        -- Cities from every shop, so the shop list's cap never changes them (review 06-02, P2-2); a book in two shops of a city once.
        facet_cities AS (SELECT "value" AS "city", "count" FROM (${unfold('city', CITIES, 'c')}) c),
        facet_shops AS (${topShops(cte('by_store'), STORE_FACET_LIMIT, selectedStore)}),
        facet_price AS (${summary?.price ?? Prisma.sql`SELECT "min", "max" FROM book_counts`})`;
}

/**
 * The mask of a value's bit in `book_rows`' `conditionBits` or `cityBits`: its place in `CONDITIONS`
 * or `CITIES` (`bookCtes`), or, on the stock summary (story 05-06), its place in its enum
 * (`enumBit` of book-stock-summary.ts, evaluated once per statement, not per book).
 */
type BitOf = (column: 'conditionBits' | 'cityBits', value: string, i: number) => Prisma.Sql;
const readerBit: BitOf = (_column, _value, i) => Prisma.sql`${1 << i}`;
const summaryBit: BitOf = (column, value) => enumBit(column === 'cityBits' ? 'City' : 'BookCondition', value);

/**
 * The distinct shops of the copies that pass every filter: with the facets, from `by_store`
 * (one row per shop already, review P3-2: no pass of its own); without, from `copies`.
 */
function shopsCount(conditions: Array<[Family, Prisma.Sql]>, withFacets: boolean): Prisma.Sql {
  return withFacets
    ? Prisma.sql`(SELECT count(*) FILTER (WHERE "kept") FROM by_store)::int`
    : Prisma.sql`(SELECT count(*) FROM (SELECT "storeId" FROM copies WHERE ${allBut(conditions)} GROUP BY "storeId") d)::int`;
}

/** The parts of a search statement that differ between the per-copy path and the summary's. */
type Path = { ctes: Prisma.Sql; page: Prisma.Sql; shops: Prisma.Sql; facets?: SummaryFacets };

/**
 * A summary path's facets (`facetCtes`): `groups`, the CTE `facet_groups` (`rayon` as text,
 * `forRayon`, `conditionBits`, `cityBits`, `books`, `priceMin`, `priceMax`), `languages`, the CTE
 * `facet_languages` (`value`, `count`), and `price` (`min`, `max`) when not from those groups.
 */
type SummaryFacets = { groups: Prisma.Sql; languages: Prisma.Sql; price?: Prisma.Sql };

/**
 * The search with no words, no price range and no shop (story 05-06), read from the stock summary
 * (`book-stock-summary.ts`) instead of every copy: the CTEs `books` and `by_store`, then `cover`,
 * `cover_details`, `page_shops`, `page_languages`, and the facets' `facet_groups` and
 * `facet_languages`, so `facetCtes`, `pageItems`, the cursor and the counts are shared, and the
 * answer is the same, field for field. Nothing is grouped per work or per (work, shop) over every
 * row (20 000 books: 66–78 ms to 25–35):
 * - the language filter is the summaries' `scope` (story 15-11): the rows of that language, else
 *   '*' (every copy of the work);
 * - the rayon filter is the work's own (both tables carry it): a work passes it or not as a whole;
 * - no city and no condition: a work's summary row is its answer (`books`), and its facets are its
 *   bit sets;
 * - a city or a condition: the kept works and their prices are the (work, shop, condition) rows that
 *   pass, grouped per work (`kept_offers`, only those rows); each work's facets come from
 *   `conditionsByCity` (the conditions it has in each city): its conditions in the city chosen, the
 *   cities where it has a condition chosen;
 * - the works per shop (`by_store`) count each (work, shop) once, on its lowest kept condition
 *   (`shopsOfOffers`);
 * - the languages' counts read the language rows, under the other filters.
 */
function summaryPath(filters: SearchFilters, sort: SearchSort): Path {
  const { rayon, conditions, language, city } = filters;
  const scope = language ?? '*';
  // On the enums themselves, not their text: one comparison per row instead of a cast each time.
  const onRayon = rayon === null ? Prisma.sql`TRUE` : Prisma.sql`"rayon" = ${rayon}::"Rayon"`;
  const onCondition = conditions.length === 0 ? Prisma.sql`TRUE` : Prisma.sql`"condition" = ANY(${conditions}::"BookCondition"[])`;
  const onCity = city === null ? Prisma.sql`TRUE` : Prisma.sql`"city" = ${city}::"City"`;
  const keptOffer = Prisma.sql`${onRayon} AND ${onCondition} AND ${onCity}`;
  // The same filters read from a copy (`l`), its shop (`s`) and its printing (`b`): the page's
  // counted copies, for their edition covers (story 15-01) and languages. The rayon is the work's.
  const keptCopy = Prisma.sql`${conditions.length === 0 ? Prisma.sql`TRUE` : Prisma.sql`l."condition" = ANY(${conditions}::"BookCondition"[])`}
    AND ${city === null ? Prisma.sql`TRUE` : Prisma.sql`s."city" = ${city}::"City"`}
    AND ${language === null ? Prisma.sql`TRUE` : Prisma.sql`b."language" = ${language}`}`;
  const newestAt = sort === 'newest' ? Prisma.sql`"newestAt"` : Prisma.sql`NULL::timestamp(3)`;
  const byStore = Prisma.sql`by_store AS (${shopsOfOffers(scope, keptOffer, conditions.length === 0 ? null : conditions, CONDITIONS)})`;
  const shops = Prisma.sql`(SELECT count(*) FILTER (WHERE "kept") FROM by_store)::int`;
  // A facet group's columns, from the grouped summary rows (`stockGroups`): each family counted
  // with every other family's filter, `has` whether a work has a copy passing the condition and city filters.
  const groups = (has: Prisma.Sql, conditionBits: Prisma.Sql, cityBits: Prisma.Sql, price: boolean) => Prisma.sql`
          SELECT "rayon"::text AS "rayon", (${has}) AS "forRayon",
                 CASE WHEN ${onRayon} THEN ${conditionBits} ELSE 0 END AS "conditionBits", CASE WHEN ${onRayon} THEN ${cityBits} ELSE 0 END AS "cityBits",
                 "books", ${price ? Prisma.sql`"minPriceXaf"` : Prisma.sql`NULL::int`} AS "priceMin", ${price ? Prisma.sql`"maxPriceXaf"` : Prisma.sql`NULL::int`} AS "priceMax"
          FROM (${stockGroups(scope, price ? onRayon : Prisma.sql`FALSE`)}) g`;
  const counted = Prisma.sql`page_covers AS MATERIALIZED (${editionCovers(cte('page_counted'), cte('heads'))}),
        ${pageLanguages(cte('page_counted'))}`;
  if (city === null && conditions.length === 0) {
    return {
      ctes: Prisma.sql`books AS (SELECT "workId", 0 AS "rank", 0::float8 AS "score", "minPriceXaf", ${newestAt} AS "newestAt" FROM (${keptWorks(scope, onRayon)}) s),
        ${byStore}`,
      page: Prisma.sql`page_summaries AS MATERIALIZED (${pageSummaries(scope)}),
        cover AS (SELECT "workId", "listingId" FROM page_summaries),
        cover_details AS MATERIALIZED (${copyDetails(cte('cover'))}),
        page_counted AS (${countedCopiesOf(cte('page_summaries'), keptCopy)}),
        ${counted},
        page_shops AS (SELECT "workId", "shopsCount" FROM page_summaries)`,
      shops,
      facets: { groups: groups(Prisma.sql`TRUE`, Prisma.sql`"conditionBits"`, Prisma.sql`"cityBits"`, true), languages: languageCounts(onRayon) },
    };
  }
  // The conditions a work has in the city chosen (or anywhere), and those of them chosen. A city
  // appended to the enum after the work's last refresh is past the array's end: NULL, no condition.
  const inCity = city === null ? Prisma.sql`"conditionBits"` : Prisma.sql`COALESCE("conditionsByCity"[${enumPosition('City', city)}], 0)`;
  const mask = conditions.length === 0 ? null : conditionMask(conditions);
  const has = mask === null ? Prisma.sql`${inCity} <> 0` : Prisma.sql`(${inCity} & ${mask}) <> 0`;
  // The cities where the work has a condition chosen: one bit per city, from its element.
  const cityBits =
    mask === null
      ? Prisma.sql`"cityBits"`
      : Prisma.join(
          CITIES.map(
            (value) =>
              Prisma.sql`CASE WHEN (COALESCE("conditionsByCity"[${enumPosition('City', value)}], 0) & ${mask}) <> 0 THEN ${enumBit('City', value)} ELSE 0 END`,
          ),
          ' | ',
        );
  return {
    ctes: Prisma.sql`kept_offers AS (${keptOffers(scope, keptOffer)}),
        books AS (SELECT "workId", 0 AS "rank", 0::float8 AS "score", "minPriceXaf", ${newestAt} AS "newestAt" FROM kept_offers),
        ${byStore}`,
    page: Prisma.sql`page_offers AS (${pageOffers(scope, keptOffer)}),
        cover AS (
          SELECT DISTINCT ON (c."workId") c."workId", c."coverListingId" AS "listingId"
          FROM page_offers c
          ORDER BY c."workId", c."minPriceXaf", c."coverCreatedAt", c."coverListingId"
          LIMIT ${SEARCH_PAGE_SIZE + 1}
        ),
        cover_details AS MATERIALIZED (${copyDetails(cte('cover'))}),
        page_counted AS (${countedCopiesOf(cte('page'), keptCopy)}),
        ${counted},
        page_shops AS (SELECT "workId", count(DISTINCT "storeId")::int AS "shopsCount" FROM page_offers GROUP BY "workId")`,
    shops,
    facets: {
      groups: groups(has, inCity, Prisma.sql`(${cityBits})`, false),
      languages: languageCounts(Prisma.sql`${onRayon} AND ${has}`),
      price: Prisma.sql`SELECT min("minPriceXaf") AS "min", max("maxPriceXaf") AS "max" FROM kept_offers`,
    },
  };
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
  /**
   * Whether a search with no words, no price and no shop reads the stock summary (story 05-06).
   * Always, in the app; a test turns it off to compare with the per-copy path.
   */
  useStockSummary = true;

  constructor(private readonly prisma: PrismaService) {}

  /**
   * The books with a copy in stock that matches `query` and `filters` (story 04-10, décidé par
   * le propriétaire le 05/12/2026: one item per book), each counted over those copies only: how
   * many shops, the lowest price, the cheapest copy's photo. In the `sort` order: most relevant
   * first by default, ties broken by the lowest price then the book id so the order is total.
   * No `query` (story 06-02): every book, which the controller allows only with a filter. An
   * ISBN finds the work, every edition's copies counted. `from` is a page number (an address,
   * `?page=`) or the cursor of the previous page (the continued list): after a cursor the page
   * starts right after that book, so stock moving between pages leaves no gap. Counts come
   * from the same filtered set as the page, in the same statement; the facets too, only for
   * an address (a continued page keeps the first page's). Every value is a bound parameter;
   * only this file's SQL is SQL.
   */
  async search(
    query: SearchQuery | null,
    from: number | SearchCursor,
    options: { filters?: SearchFilters; sort?: SearchSort; lang?: string | null } = {},
  ): Promise<SearchResultsDto> {
    const { filters = NO_FILTERS, sort = 'relevance', lang = null } = options;
    const page = typeof from === 'number' ? from : from.page + 1;
    const offset = typeof from === 'number' ? (from - 1) * SEARCH_PAGE_SIZE : 0;
    const after = typeof from === 'number' ? Prisma.sql`TRUE` : afterCursor(from);
    const withFacets = typeof from === 'number';
    // No words, no price range, no shop: the stock summary has the books grouped already (story 05-06).
    const fromSummary = this.useStockSummary && query === null && filters.priceMin === null && filters.priceMax === null && filters.store === null;
    const path = (found: Prisma.Sql): Path & { start: Prisma.Sql } => {
      if (fromSummary) return { start: Prisma.sql`WITH`, ...summaryPath(filters, sort) };
      const { cte: copies, flags: conditions } = flagged(filterConditions(filters), withFacets);
      return {
        start: Prisma.sql`${found},`,
        ctes: Prisma.sql`${copies},
        ${bookCtes(conditions, withFacets, sort)}`,
        page: pageCtes(allBut(conditions), SEARCH_PAGE_SIZE + 1),
        shops: shopsCount(conditions, withFacets),
      };
    };
    const row = await this.inTimeLimit(query, (found, normalised) => {
      const { start, ctes, page: pageParts, shops, facets } = path(found);
      return this.prisma.$queryRaw<Row[]>(Prisma.sql`
        ${start}
        ${ctes},
        counts AS (SELECT (SELECT count(*) FROM books)::int AS "total"),
        page AS (
          -- One more than a page: whether it exists says if there is a next page.
          SELECT * FROM books
          WHERE ${after}
          ORDER BY ${pageOrder(sort)}
          LIMIT ${SEARCH_PAGE_SIZE + 1} OFFSET ${offset}
        ),
        ${pageHeads([filters.language, lang])},
        ${pageParts}${withFacets ? facetCtes(filters.store, facets) : Prisma.empty}
        SELECT c."total", ${shops} AS "shops", ${pageItems(sort, query, normalised)} AS "items",
               ${withFacets ? FACETS_JSON : Prisma.sql`NULL::json`} AS "facets"
        FROM counts c
      `);
    }, { lang });
    const items = row.items.slice(0, SEARCH_PAGE_SIZE);
    const last = items.at(-1);
    return {
      query: query?.text ?? null,
      page,
      pageSize: SEARCH_PAGE_SIZE,
      total: row.total,
      shops: row.shops,
      next:
        row.items.length > SEARCH_PAGE_SIZE && last
          ? encodeCursor({
              page,
              sort,
              rank: last.rank,
              score: last.score,
              priceXaf: last.minPriceXaf,
              createdMs: last.newestMs ?? 0,
              id: last.workId,
              scope: searchScope(query, filters, lang),
            })
          : null,
      items: items.map((item) => toSearchCard(item, lang)),
      facets: row.facets === null ? null : toFacets(row.facets, filters),
    };
  }

  /**
   * A shop's copies (story 04-10: its page keeps one card per copy, each opening its own offer):
   * the copies in stock that match the words and every filter (the controller requires `store`),
   * one item each, in the search's orders on the copy's own keys (its price, its publication, its
   * listing id last), paged by number or by a `copy` cursor. No facets.
   */
  async copies(
    query: SearchQuery | null,
    from: number | SearchCursor,
    options: { filters: SearchFilters; sort?: SearchSort },
  ): Promise<CopyResultsDto> {
    const { filters, sort = 'relevance' } = options;
    const page = typeof from === 'number' ? from : from.page + 1;
    const offset = typeof from === 'number' ? (from - 1) * SEARCH_PAGE_SIZE : 0;
    const after = typeof from === 'number' ? Prisma.sql`TRUE` : afterCursor(from, COPY_KEYS);
    const row = await this.inTimeLimit(query, (found) => this.prisma.$queryRaw<CopyListRow[]>(Prisma.sql`
        ${found},
        copies AS (SELECT * FROM matches WHERE ${allBut(filterConditions(filters))}),
        page AS (
          -- One more than a page: whether it exists says if there is a next page.
          SELECT * FROM copies
          WHERE ${after}
          ORDER BY ${pageOrder(sort, '', COPY_KEYS)}
          LIMIT ${SEARCH_PAGE_SIZE + 1} OFFSET ${offset}
        ),
        -- Read once (as cover_details): joined inline, a plan without statistics reads it again per copy.
        page_details AS MATERIALIZED (${copyDetails(cte('page'))})
        SELECT (SELECT count(*) FROM copies)::int AS "total", COALESCE((
            SELECT json_agg(json_build_object(
                'rank', p."rank", 'score', p."score", 'listingId', p."listingId", 'priceXaf', p."priceXaf",
                'createdMs', (extract(epoch FROM p."createdAt") * 1000)::bigint, 'condition', d."condition",
                'photoUrl', d."photoUrl", 'photoIsCover', d."photoIsCover", 'bookSlug', b."slug", 'title', b."title", 'author', b."author",
                'storeSlug', d."storeSlug", 'storeName', d."storeName", 'district', d."district")
              ORDER BY ${pageOrder(sort, 'p.', COPY_KEYS)})
            FROM page p
            JOIN "Book" b ON b."id" = p."bookId"
            JOIN page_details d ON d."listingId" = p."listingId"
          ), '[]'::json) AS "items"
      `));
    const items = row.items.slice(0, SEARCH_PAGE_SIZE);
    const last = items.at(-1);
    return {
      query: query?.text ?? null,
      page,
      pageSize: SEARCH_PAGE_SIZE,
      total: row.total,
      next:
        row.items.length > SEARCH_PAGE_SIZE && last
          ? encodeCursor(
              {
                page,
                sort,
                rank: last.rank,
                score: last.score,
                priceXaf: last.priceXaf,
                createdMs: last.createdMs,
                id: last.listingId,
                scope: searchScope(query, filters),
              },
              'copy',
            )
          : null,
      items: items.map(toCopyItem),
    };
  }

  /**
   * What the live search shows while the reader types (story 06-05): the first SUGGEST_SIZE
   * books of the full search's first page (same matches, same order, the same cards: story
   * 04-10), the full search's `total` in books (so « Voir les N livres » says what the page will
   * show), and up to SUGGEST_AUTHORS authors whose name holds every word of the query, with how
   * many books in stock and shops they have among those matches. No facets, no cursor. Under
   * its own short time limit (`suggestTimeoutMs`): asked at every pause in the typing.
   */
  async suggest(query: SearchQuery, lang: string | null = null): Promise<SuggestResultsDto> {
    const statement = (found: Prisma.Sql, normalised: Normalised) => this.prisma.$queryRaw<SuggestRow[]>(Prisma.sql`
        ${found},
        ${flagged([]).cte},
        ${bookCtes([], false, 'relevance')},
        page AS (SELECT * FROM books ORDER BY ${pageOrder('relevance')} LIMIT ${SUGGEST_SIZE}),
        ${pageHeads([lang])},
        ${pageCtes(Prisma.sql`TRUE`, SUGGEST_SIZE)},
        authors AS (
          -- The match was decided once per printing ("authorMatch"); only its copies are joined back.
          -- One row per compared author (story 15-11: « Newport, Cal » is « Cal Newport »), with the
          -- spelling of its oldest printing; an author that names nobody keeps its own.
          SELECT (array_agg(b."author" ORDER BY b."createdAt", b."id"))[1] AS "name",
            count(DISTINCT m."workId")::int AS "books", count(DISTINCT m."storeId")::int AS "shops"
          FROM matches m
          JOIN "Book" b ON b."id" = m."bookId"
          WHERE m."authorMatch"
          GROUP BY COALESCE(b."workAuthor", b."searchAuthor")
          ORDER BY "books" DESC, "shops" DESC, "name"
          LIMIT ${SUGGEST_AUTHORS}
        )
        SELECT (SELECT count(*) FROM books)::int AS "total", ${pageItems('relevance', query, normalised)} AS "items",
          COALESCE((SELECT json_agg(a ORDER BY a."books" DESC, a."shops" DESC, a."name") FROM authors a), '[]'::json) AS "authors"
      `);
    const row = await this.inTimeLimit(query, statement, { timeoutMs: this.suggestTimeoutMs, authorMatch: true, lang });
    return { query: query.text, total: row.total, items: row.items.map((item) => toSearchCard(item, lang)), authors: row.authors };
  }

  /**
   * Runs `statement` — which starts with the CTEs `ranked`, then with a query `found` (one row per
   * work found: story 15-11), and `matches` (every copy in stock of every printing of those works,
   * narrow) handed to it — in one transaction with the search's time limit (`timeoutMs`, the full
   * search's by default), and answers its one row. With `authorMatch`, every printing and copy also
   * carries `authorMatch` (`authorMatches`, decided once per printing). A statement Postgres stopped
   * is `SEARCH_TOO_SLOW`.
   */
  private async inTimeLimit<T>(
    query: SearchQuery | null,
    statement: (found: Prisma.Sql, normalised: Normalised) => Prisma.PrismaPromise<T[]>,
    options: { timeoutMs?: number; authorMatch?: boolean; lang?: string | null } = {},
  ): Promise<T> {
    const { timeoutMs = this.statementTimeoutMs, authorMatch = false, lang = null } = options;
    try {
      const normalised = await this.normalise(query);
      const author = authorMatch && query !== null ? Prisma.sql`, ${authorMatches(query, normalised)} AS "authorMatch"` : Prisma.empty;
      // Words (story 15-03): a book is also found by another title of its own (`alias_best`), the
      // books its own text matches first, then those only a title found (a handful, by id).
      const words = hasWords(query);
      const columns = Prisma.sql`b."id", b."workId", b."searchText", b."workRayon" AS "rayon", b."language"`;
      const aliasColumns = Prisma.sql`ab."tier" AS "aliasTier", ab."weak" AS "aliasWeak", ab."title" AS "aliasTitle", ab."language" AS "aliasLanguage", ab."searchTitle" AS "aliasText"`;
      const ranked = words
        ? Prisma.sql`${aliasCtes(normalised)}
        ranked AS (
          -- Books first, so the text is matched once per book, not once per copy.
          SELECT ${columns}, ${rank(query, normalised)} AS "ownTier", ${aliasColumns}${author}
          FROM "Book" b LEFT JOIN alias_best ab ON ab."bookId" = b."id"
          WHERE ${matches(query, normalised)}
          UNION ALL
          SELECT ${columns}, 4 AS "ownTier", ${aliasColumns}${author}
          FROM alias_best ab JOIN "Book" b ON b."id" = ab."bookId"
          WHERE NOT COALESCE(${matches(query, normalised)}, FALSE)
        )`
        : Prisma.sql`ranked AS (
          SELECT ${columns}, ${rank(query, normalised)} AS "ownTier", NULL::int AS "aliasTier", FALSE AS "aliasWeak",
            NULL::text AS "aliasTitle", NULL::text AS "aliasLanguage", NULL::text AS "aliasText"${author}
          FROM "Book" b
          WHERE ${matches(query, normalised)}
        )`;
      // One result per work (story 15-11): the work's best printing decides its rank and its
      // closeness (then a match by its own text before one by another title), then every printing
      // of the work is read for its copies, matched or not. Only a work of several printings (`several`,
      // few) has one to choose and others to read: the rest pass through as they are (the p95,
      // measured: a sort and a join over every matched book otherwise). Without a query every printing
      // is already in `ranked`, all of one rank.
      const matched = Prisma.sql`
            -- The other title it was found by, shown on the card when no printing matched as well
            -- by its own text, and its language is not that printing's.
            CASE WHEN s."aliasTier" < s."workTier" AND s."aliasLanguage" IS DISTINCT FROM s."language" THEN s."aliasTitle" END AS "matchedTitle",
            CASE WHEN s."aliasTier" < s."workTier" AND s."aliasLanguage" IS DISTINCT FROM s."language" THEN s."aliasLanguage" END AS "matchedLanguage"`;
      const printings =
        query === null
          ? Prisma.sql`printings AS (SELECT r."id", r."workId", 0 AS "rank", 0::float8 AS "score", r."rayon", r."language" FROM ranked r)`
          : Prisma.sql`several AS (SELECT DISTINCT "workId" FROM "Book" WHERE "workId" <> "id"),
        scored AS (
          SELECT r."id", r."workId", r."rayon", r."language", r."ownTier", r."aliasTier", r."aliasTitle", r."aliasLanguage", r."aliasText"${authorMatch ? Prisma.sql`, r."authorMatch"` : Prisma.empty},
            ${words ? compositeRank(lang) : Prisma.sql`r."ownTier"`} AS "rank", ${score(query, normalised)} AS "score",
            w."workId" IS NOT NULL AS "several"
          FROM ranked r LEFT JOIN several w ON w."workId" = r."workId"
        ),
        -- A work of several printings: its best one. A work of one is that printing, nothing to choose:
        -- it is read from "scored" below, never copied through one more list (story 15-11, « Speed »).
        best AS (
          SELECT DISTINCT ON (s."workId") s."workId", s."rank", s."score", s."rayon", ${matched}
          FROM (
            -- "workTier": the best match any printing of the work has by its own text.
            SELECT scored.*, min("ownTier") OVER (PARTITION BY "workId") AS "workTier" FROM scored WHERE "several"
          ) s
          ORDER BY s."workId", s."rank", s."score" DESC, COALESCE(s."aliasTier" < s."ownTier", FALSE), s."id"
        ),
        -- What the page's cards read of the works found: read once, for the page only.
        found AS NOT MATERIALIZED (
          SELECT s."workId", FALSE AS "several", ${matched} FROM (SELECT scored.*, "ownTier" AS "workTier" FROM scored WHERE NOT "several") s
          UNION ALL SELECT f."workId", TRUE, f."matchedTitle", f."matchedLanguage" FROM best f
        ),
        printings AS (
          SELECT s."id", s."workId", s."rank", s."score", s."rayon", s."language"${authorMatch ? Prisma.sql`, s."authorMatch"` : Prisma.empty}
          FROM scored s WHERE NOT s."several"
          UNION ALL
          -- OFFSET 0: one index probe per work, never a hash of every "Book" (these few works are over-estimated).
          SELECT b."id", f."workId", f."rank", f."score", f."rayon", b."language"${author}
          FROM best f CROSS JOIN LATERAL (SELECT p."id", p."language", p."searchAuthor" FROM "Book" p WHERE p."workId" = f."workId" OFFSET 0) b
        )`;
      const found = Prisma.sql`
        WITH ${ranked}, ${printings},
        -- Narrow: ids, price, rank and the filtered columns are all that counting, filtering and ordering need.
        -- An ISBN finds the work (its printing's search text holds its editions' ISBNs): every copy.
        matches AS (${inStockCopies(cte('printings'), Prisma.sql`f."workId", f."rank", f."score", f."rayon", f."language"${authorMatch ? Prisma.sql`, f."authorMatch"` : Prisma.empty}`)})`;
      // The limit and the search in one transaction (`SET LOCAL` lasts until its end), sent as
      // a batch: an interactive transaction doubled the p95 under load (measured, Decisions).
      // No JIT (story 15-03, review round 2): the titles' vouching subqueries lift the estimate over
      // `jit_above_cost`, and compiling took 96 ms of a 150 ms search (measured on 20 000 books).
      // An index page costs what a table page does (story 15-11): the searched tables are in memory, and
      // at the default 4 a search of 90 copies reads and hashes the whole of "Listing" and "Book".
      // Only with a query: the searches without one read the stock summary, and keep their plans.
      const [, rows] = await this.prisma.$transaction([
        this.prisma
          .$executeRaw`SELECT set_config('statement_timeout', ${String(timeoutMs)}, true), set_config('work_mem', '32MB', true), set_config('jit', 'off', true), set_config('random_page_cost', CASE WHEN ${query !== null} THEN '1.1' ELSE current_setting('random_page_cost') END, true)`,
        statement(found, normalised),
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

/** Whether the query is words: found also by another title (story 15-03), which an ISBN has not. */
function hasWords(query: SearchQuery | null): boolean {
  return query !== null && query.kind !== 'isbn';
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
 * The books after the cursor's, in the page order (`pageOrder`, on the columns of `books`):
 * the order is total (the book id breaks every tie), so nothing is seen twice or skipped.
 */
function afterCursor(cursor: SearchCursor, keys: SortKeys = BOOK_KEYS): Prisma.Sql {
  const { sort, rank: r, score: s, priceXaf: p, createdMs: c, id } = cursor;
  const price = Prisma.raw(`"${keys.price}"`);
  const newest = Prisma.raw(`"${keys.newest}"`);
  const key = Prisma.raw(`"${keys.id}"`);
  if (sort === 'price-asc') return Prisma.sql`(${price}, ${key}) > (${p}::int, ${id}::uuid)`;
  if (sort === 'price-desc') return Prisma.sql`(${price} < ${p}::int OR (${price} = ${p}::int AND ${key} > ${id}::uuid))`;
  if (sort === 'newest') {
    // `createdAt` is a timestamp(3): the cursor's whole milliseconds give it back exactly.
    const at = Prisma.sql`('epoch'::timestamp + ${c}::bigint * interval '1 millisecond')`;
    return Prisma.sql`(${newest} < ${at} OR (${newest} = ${at} AND ${key} > ${id}::uuid))`;
  }
  return Prisma.sql`("rank" > ${r}
    OR ("rank" = ${r} AND ("score" < ${s}::float8
      OR ("score" = ${s}::float8 AND (${price}, ${key}) > (${p}::int, ${id}::uuid)))))`;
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
