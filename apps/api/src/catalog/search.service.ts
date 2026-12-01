import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import type { BookCondition } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { copyDetails, cte, inStockCopies } from './in-stock-copies.js';
import {
  encodeCursor,
  escapeLike,
  oneEditAnchors,
  oneEditPatterns,
  PREFIX_MAX_LENGTH,
  SEARCH_PAGE_SIZE,
  type SearchCursor,
  type SearchQuery,
} from './search-query.js';
import type { SearchItemDto, SearchResultsDto } from './search.dto.js';

/**
 * What a book is searched by: title, author and ISBN digits, normalised. A column Postgres
 * generates and stores on every write (migration 20261129120000_book_search), so a search
 * reads it instead of normalising every book again.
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

/** The query's text and words after `binah_normalise`, the same normalisation as the books'. */
type Normalised = { text: string; words: string[] };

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

function matches(query: SearchQuery, normalised: Normalised): Prisma.Sql {
  if (query.kind === 'isbn')
    return Prisma.sql`${SEARCH_TEXT} LIKE ${`%${query.digits}%`}`;
  const words = normalised.words.filter((word) => word.length > 0);
  if (words.length === 0) return Prisma.sql`FALSE`;
  return Prisma.join(words.map(wordMatches), ' AND ');
}

/**
 * Exact title first, then the query inside the title, then inside the author, then the rest.
 * Read from the stored columns: `searchText` is the normalised title, a space, then the
 * normalised author (and ISBN digits), so what follows the title is the author's part.
 */
function rank(query: SearchQuery, normalised: Normalised): Prisma.Sql {
  if (query.kind === 'isbn') return Prisma.sql`0`;
  const inside = `%${escapeLike(normalised.text)}%`;
  return Prisma.sql`CASE
    WHEN b."searchTitle" = ${normalised.text} THEN 0
    WHEN b."searchTitle" LIKE ${inside} THEN 1
    WHEN substr(b."searchText", char_length(b."searchTitle") + 2) LIKE ${inside} THEN 2
    ELSE 3 END`;
}

/**
 * Closeness to the whole query, to order books of the same rank (never a filter). Only the
 * books found through a typo (rank 3) need it: a book whose title or author contains the
 * query scores 1 anyway, and skipping `word_similarity` there saves most of a broad search's
 * time (review round 2: ~40 % on 6 000 matching books). Reads the rank `ranked` computed once.
 */
function score(query: SearchQuery, normalised: Normalised): Prisma.Sql {
  if (query.kind === 'isbn') return Prisma.sql`0::float8`;
  return Prisma.sql`CASE WHEN r."rank" < 3 THEN 1::float8 ELSE word_similarity(${normalised.text}, r."searchText") END`;
}

type Row = {
  total: number;
  books: number;
  shops: number;
  items: Array<{
    rank: number;
    score: number;
    listingId: string;
    priceXaf: number;
    condition: BookCondition;
    photoUrl: string | null;
    bookSlug: string;
    title: string;
    author: string;
    storeSlug: string;
    storeName: string;
    district: string;
  }>;
};

@Injectable()
export class SearchService {
  /** Overridable by a test, to see a stopped search answer cleanly. */
  statementTimeoutMs = SEARCH_STATEMENT_TIMEOUT_MS;

  constructor(private readonly prisma: PrismaService) {}

  /**
   * The copies in stock that match `query` (rules P3, P5: one item per listing, each
   * naming its own shop), most relevant first, ties broken by price then listing id so
   * the order is stable. `from` is a page number (an address, `?page=`) or the cursor of
   * the previous page (the continued list): after a cursor the page starts right after
   * that copy, so stock moving between pages leaves no gap. Counts come from the same
   * filtered set as the page, in the same statement. Every value is a bound parameter;
   * only this file's SQL is SQL.
   */
  async search(
    query: SearchQuery,
    from: number | SearchCursor,
  ): Promise<SearchResultsDto> {
    const page = typeof from === 'number' ? from : from.page + 1;
    const offset = typeof from === 'number' ? (from - 1) * SEARCH_PAGE_SIZE : 0;
    const after =
      typeof from === 'number' ? Prisma.sql`TRUE` : afterCursor(from);
    let row: Row;
    try {
      const normalised = await this.normalise(query);
      // The limit and the search in one transaction (`SET LOCAL` lasts until its end), sent as
      // a batch: an interactive transaction doubled the p95 under load (measured, Decisions).
      const [, rows] = await this.prisma.$transaction([
        this.prisma
          .$executeRaw`SELECT set_config('statement_timeout', ${String(this.statementTimeoutMs)}, true)`,
        this.prisma.$queryRaw<Row[]>(Prisma.sql`
        WITH ranked AS (
          -- Books first, so the text is matched once per book, not once per copy.
          SELECT b."id", b."searchText", ${rank(query, normalised)} AS "rank"
          FROM "Book" b
          WHERE ${matches(query, normalised)}
        ), found AS (
          SELECT r."id", r."rank", ${score(query, normalised)} AS "score" FROM ranked r
        ),
        -- Narrow: ids, price and rank are all that counting and ordering need.
        matches AS (${inStockCopies(cte('found'), Prisma.sql`f."rank", f."score"`)}),
        counts AS (
          SELECT count(*)::int AS "total",
                 (SELECT count(*) FROM (SELECT DISTINCT "bookId" FROM matches) d)::int AS "books",
                 (SELECT count(*) FROM (SELECT DISTINCT "storeId" FROM matches) d)::int AS "shops"
          FROM matches
        ),
        page AS (
          -- One more than a page: whether it exists says if there is a next page.
          SELECT * FROM matches
          WHERE ${after}
          ORDER BY "rank", "score" DESC, "priceXaf", "listingId"
          LIMIT ${SEARCH_PAGE_SIZE + 1} OFFSET ${offset}
        ),
        details AS (${copyDetails(cte('page'))})
        SELECT c."total", c."books", c."shops",
          COALESCE((
            -- Only the page's copies are read in full.
            SELECT json_agg(json_build_object(
                'rank', p."rank", 'score', p."score",
                'listingId', p."listingId", 'priceXaf', p."priceXaf", 'condition', d."condition",
                'photoUrl', d."photoUrl", 'bookSlug', b."slug", 'title', b."title", 'author', b."author",
                'storeSlug', d."storeSlug", 'storeName', d."storeName", 'district', d."district")
              ORDER BY p."rank", p."score" DESC, p."priceXaf", p."listingId")
            FROM page p
            JOIN "Book" b ON b."id" = p."bookId"
            JOIN details d ON d."listingId" = p."listingId"
          ), '[]'::json) AS "items"
        FROM counts c
      `),
      ]);
      row = rows[0]!;
    } catch (error) {
      if (stoppedByTimeout(error))
        throw new ApiError(
          HttpStatus.SERVICE_UNAVAILABLE,
          'SEARCH_TOO_SLOW',
          'La recherche a pris trop de temps. Essayez des mots plus précis.',
        );
      throw error;
    }
    const items = row.items.slice(0, SEARCH_PAGE_SIZE);
    const last = items.at(-1);
    return {
      query: query.text,
      page,
      pageSize: SEARCH_PAGE_SIZE,
      total: row.total,
      books: row.books,
      shops: row.shops,
      next:
        row.items.length > SEARCH_PAGE_SIZE && last
          ? encodeCursor({
              page,
              rank: last.rank,
              score: last.score,
              priceXaf: last.priceXaf,
              listingId: last.listingId,
            })
          : null,
      items: items.map((item): SearchItemDto => ({
        listingId: item.listingId,
        book: { slug: item.bookSlug, title: item.title, author: item.author },
        store: {
          slug: item.storeSlug,
          name: item.storeName,
          district: item.district,
        },
        condition: item.condition,
        photoUrl: allowedPhotoUrl(item.photoUrl),
        priceXaf: item.priceXaf,
      })),
    };
  }

  /** One round trip so the words are normalised by the SQL function the index uses, not by a JS copy of it. */
  private async normalise(query: SearchQuery): Promise<Normalised> {
    if (query.kind === 'isbn') return { text: query.text, words: [] };
    const values = [query.text, ...query.words];
    const rows = await this.prisma.$queryRaw<Array<{ normalised: string[] }>>(
      Prisma.sql`SELECT ARRAY[${Prisma.join(values.map((value) => Prisma.sql`public.binah_normalise(${value})`))}]::text[] AS "normalised"`,
    );
    const [text = '', ...words] = rows[0]!.normalised;
    return { text, words };
  }
}

/**
 * The copies after the cursor's, in the page order (rank up, score down, price up, id up):
 * the order is total (the listing id breaks every tie), so nothing is seen twice or skipped.
 */
function afterCursor(cursor: SearchCursor): Prisma.Sql {
  const { rank: r, score: s, priceXaf: p, listingId: id } = cursor;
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
