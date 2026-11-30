import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { BookCondition } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { copyDetails, inStockCopies } from './in-stock-copies.js';
import { escapeLike, oneEditAnchors, oneEditPatterns, PREFIX_MAX_LENGTH, SEARCH_PAGE_SIZE, type SearchQuery } from './search-query.js';
import type { SearchItemDto, SearchResultsDto } from './search.dto.js';

/**
 * What a book is searched by: title, author and ISBN digits, normalised. A column Postgres
 * generates and stores on every write (migration 20261129120000_book_search), so a search
 * reads it instead of normalising every book again.
 */
const SEARCH_TEXT = Prisma.sql`b."searchText"`;

/**
 * Where a copy's photo may come from: our image host, or the dev seed's own files. The
 * database refuses anything else (CHECK `Listing_photoUrl_allowed`); checked again here so a
 * row written around it never reaches a reader's browser.
 */
const ALLOWED_PHOTO = /^(https:\/\/res\.cloudinary\.com\/|\/seed\/listings\/)\S*$/;

export function allowedPhotoUrl(value: string | null): string | null {
  return value !== null && ALLOWED_PHOTO.test(value) ? value : null;
}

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
  if (query.kind === 'isbn') return Prisma.sql`${SEARCH_TEXT} LIKE ${`%${query.digits}%`}`;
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
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The copies in stock that match `query` (rules P3, P5: one item per listing, each
   * naming its own shop), most relevant first, ties broken by price then listing id so
   * the order is stable. Counts come from the same filtered set as the page, in the
   * same statement. Every value is a bound parameter; only this file's SQL is SQL.
   */
  async search(query: SearchQuery, page: number): Promise<SearchResultsDto> {
    const offset = (page - 1) * SEARCH_PAGE_SIZE;
    const normalised = await this.normalise(query);
    const rows = await this.prisma.$queryRaw<Row[]>(Prisma.sql`
        WITH ranked AS (
          -- Books first, so the text is matched once per book, not once per copy.
          SELECT b."id", b."searchText", ${rank(query, normalised)} AS "rank"
          FROM "Book" b
          WHERE ${matches(query, normalised)}
        ), found AS (
          SELECT r."id", r."rank", ${score(query, normalised)} AS "score" FROM ranked r
        ),
        -- Narrow: ids, price and rank are all that counting and ordering need.
        matches AS (${inStockCopies(Prisma.sql`f."rank", f."score"`)}),
        counts AS (
          SELECT count(*)::int AS "total",
                 (SELECT count(*) FROM (SELECT DISTINCT "bookId" FROM matches) d)::int AS "books",
                 (SELECT count(*) FROM (SELECT DISTINCT "storeId" FROM matches) d)::int AS "shops"
          FROM matches
        ),
        page AS (
          SELECT * FROM matches
          ORDER BY "rank", "score" DESC, "priceXaf", "listingId"
          LIMIT ${SEARCH_PAGE_SIZE} OFFSET ${offset}
        )
        SELECT c."total", c."books", c."shops",
          COALESCE((
            -- Only the page's copies are read in full.
            SELECT json_agg(json_build_object(
                'listingId', p."listingId", 'priceXaf', p."priceXaf", 'condition', l."condition",
                'photoUrl', l."photoUrl", 'bookSlug', b."slug", 'title', b."title", 'author', b."author",
                'storeSlug', s."slug", 'storeName', s."name", 'district', s."district")
              ORDER BY p."rank", p."score" DESC, p."priceXaf", p."listingId")
            FROM page p
            JOIN "Book" b ON b."id" = p."bookId"
            ${copyDetails()}
          ), '[]'::json) AS "items"
        FROM counts c
      `);
    const row = rows[0]!;
    return {
      query: query.text,
      page,
      pageSize: SEARCH_PAGE_SIZE,
      total: row.total,
      books: row.books,
      shops: row.shops,
      items: row.items.map(
        (item): SearchItemDto => ({
          listingId: item.listingId,
          book: { slug: item.bookSlug, title: item.title, author: item.author },
          store: { slug: item.storeSlug, name: item.storeName, district: item.district },
          condition: item.condition,
          photoUrl: allowedPhotoUrl(item.photoUrl),
          priceXaf: item.priceXaf,
        }),
      ),
    };
  }

  /** One round trip so the words are normalised by the SQL function the index uses, not by a JS copy of it. */
  private async normalise(query: SearchQuery): Promise<Normalised> {
    if (query.kind === 'isbn') return { text: query.text, words: [] };
    const values = [query.text, ...query.words];
    const rows = await this.prisma.$queryRaw<Array<{ normalised: string[] }>>(
      Prisma.sql`SELECT ARRAY[${Prisma.join(values.map((value) => Prisma.sql`binah_normalise(${value})`))}]::text[] AS "normalised"`,
    );
    const [text = '', ...words] = rows[0]!.normalised;
    return { text, words };
  }
}
