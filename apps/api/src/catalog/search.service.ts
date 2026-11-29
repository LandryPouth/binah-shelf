import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { BookCondition } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { escapeLike, oneEditPatterns, PREFIX_MAX_LENGTH, SEARCH_PAGE_SIZE, type SearchQuery } from './search-query.js';
import type { SearchItemDto, SearchResultsDto } from './search.dto.js';

/** What a book is searched by, normalised once in SQL (migration 20261129120000_book_search). */
const SEARCH_TEXT = Prisma.sql`binah_book_search_text(b."title", b."author", b."isbn")`;

/** The query's text and words after `binah_normalise`, the same normalisation as the books'. */
type Normalised = { text: string; words: string[] };

/** Where a 1–2 letter word may start: the text's start, or after a space, an apostrophe or a hyphen. */
const WORD_STARTS = ['', '% ', "%'", '%-'];

/**
 * The word is in the book's search text: as a word start (1–2 letters), anywhere (3–4),
 * or within one edit (5+). The word is normalised BEFORE it is escaped, so `unaccent`
 * cannot turn a full-width ％ or ＿ back into a wildcard. A single pattern (3–4 letters)
 * can be served by Book_search_text_idx; several go through `LIKE ANY`, which computes the
 * book's text once per row but reads the whole Book table: a GIN index cannot serve an
 * array of patterns. Fine at today's catalogue size (see the story's p95 test); a large
 * catalogue would want a stored, indexed column of words instead.
 */
function wordMatches(word: string): Prisma.Sql {
  const length = Array.from(word).length;
  const patterns =
    length <= PREFIX_MAX_LENGTH
      ? WORD_STARTS.map((start) => `${start}${escapeLike(word)}%`)
      : oneEditPatterns(word).map((pattern) => `%${pattern}%`);
  if (patterns.length === 1) return Prisma.sql`${SEARCH_TEXT} LIKE ${patterns[0]}`;
  return Prisma.sql`${SEARCH_TEXT} LIKE ANY (ARRAY[${Prisma.join(patterns)}]::text[])`;
}

function matches(query: SearchQuery, normalised: Normalised): Prisma.Sql {
  if (query.kind === 'isbn') return Prisma.sql`${SEARCH_TEXT} LIKE ${`%${query.digits}%`}`;
  const words = normalised.words.filter((word) => word.length > 0);
  if (words.length === 0) return Prisma.sql`FALSE`;
  return Prisma.join(words.map(wordMatches), ' AND ');
}

/** Exact title first, then the query inside the title, then inside the author, then the rest. */
function rank(query: SearchQuery, normalised: Normalised): Prisma.Sql {
  if (query.kind === 'isbn') return Prisma.sql`0`;
  const inside = `%${escapeLike(normalised.text)}%`;
  return Prisma.sql`CASE
    WHEN binah_normalise(b."title") = ${normalised.text} THEN 0
    WHEN binah_normalise(b."title") LIKE ${inside} THEN 1
    WHEN binah_normalise(b."author") LIKE ${inside} THEN 2
    ELSE 3 END`;
}

/** Closeness to the whole query, to order books of the same rank (never a filter). */
function score(query: SearchQuery, normalised: Normalised): Prisma.Sql {
  if (query.kind === 'isbn') return Prisma.sql`0::float8`;
  return Prisma.sql`word_similarity(${normalised.text}, ${SEARCH_TEXT})`;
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
        WITH found AS (
          -- Books first, so the text is matched once per book, not once per copy.
          SELECT b."id", b."slug", b."title", b."author", ${rank(query, normalised)} AS "rank", ${score(query, normalised)} AS "score"
          FROM "Book" b
          WHERE ${matches(query, normalised)}
        ), matches AS (
          SELECT l."id" AS "listingId", l."priceXaf", l."condition", l."photoUrl", l."bookId", l."storeId",
                 f."slug" AS "bookSlug", f."title", f."author",
                 s."slug" AS "storeSlug", s."name" AS "storeName", s."district",
                 f."rank", f."score"
          FROM found f
          JOIN "Listing" l ON l."bookId" = f."id" AND l."quantity" > 0
          JOIN "Store" s ON s."id" = l."storeId"
        )
        SELECT
          (SELECT count(*) FROM matches)::int AS "total",
          (SELECT count(DISTINCT "bookId") FROM matches)::int AS "books",
          (SELECT count(DISTINCT "storeId") FROM matches)::int AS "shops",
          COALESCE((
            SELECT json_agg(p ORDER BY p."rank", p."score" DESC, p."priceXaf", p."listingId")
            FROM (
              SELECT * FROM matches
              ORDER BY "rank", "score" DESC, "priceXaf", "listingId"
              LIMIT ${SEARCH_PAGE_SIZE} OFFSET ${offset}
            ) p
          ), '[]'::json) AS "items"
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
          photoUrl: item.photoUrl,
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
