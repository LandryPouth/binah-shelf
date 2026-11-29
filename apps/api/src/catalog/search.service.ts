import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { BookCondition } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  escapeLike,
  FUZZY_MIN_LENGTH,
  PREFIX_MAX_LENGTH,
  SEARCH_PAGE_SIZE,
  type SearchQuery,
  swappedLetters,
} from './search-query.js';
import type { SearchItemDto, SearchResultsDto } from './search.dto.js';

/**
 * Share of a word's trigrams found in the closest part of the text for the two to be
 * close. `pg_trgm`'s default (0.6) lets an extra letter through but not a missing one;
 * 0.5 accepts one typo in a word of 5 letters or more (« oyonno » ~ « oyono »). Compared
 * directly rather than through `<%`, whose threshold would need a transaction per search.
 */
const WORD_SIMILARITY_THRESHOLD = 0.5;

/** What a book is searched by, normalised once in SQL (migration 20261129120000_book_search). */
const SEARCH_TEXT = Prisma.sql`binah_book_search_text(b."title", b."author", b."isbn")`;
const normalise = (value: string) => Prisma.sql`binah_normalise(${value})`;

/** The word is in the book's search text: as a word start (1–2 letters), anywhere (3–4), or close (5+). */
function wordMatches(word: string): Prisma.Sql {
  const like = normalise(escapeLike(word));
  const length = Array.from(word).length; // in letters, so « été » is 3, not its UTF-16 units
  if (length <= PREFIX_MAX_LENGTH) {
    return Prisma.sql`(${SEARCH_TEXT} LIKE ${like} || '%' OR ${SEARCH_TEXT} LIKE '% ' || ${like} || '%')`;
  }
  if (length < FUZZY_MIN_LENGTH) {
    return Prisma.sql`${SEARCH_TEXT} LIKE '%' || ${like} || '%'`;
  }
  const exact = [word, ...swappedLetters(word)].map((text) => Prisma.sql`'%' || ${normalise(escapeLike(text))} || '%'`);
  return Prisma.sql`(${SEARCH_TEXT} LIKE ANY (ARRAY[${Prisma.join(exact)}]) OR word_similarity(${normalise(word)}, ${SEARCH_TEXT}) >= ${WORD_SIMILARITY_THRESHOLD})`;
}

function matches(query: SearchQuery): Prisma.Sql {
  if (query.kind === 'isbn') return Prisma.sql`${SEARCH_TEXT} LIKE ${`%${query.digits}%`}`;
  return Prisma.join(query.words.map(wordMatches), ' AND ');
}

/** Exact title first, then the query inside the title, then inside the author, then the rest. */
function rank(query: SearchQuery): Prisma.Sql {
  if (query.kind === 'isbn') return Prisma.sql`0`;
  const inside = Prisma.sql`'%' || ${normalise(escapeLike(query.text))} || '%'`;
  return Prisma.sql`CASE
    WHEN binah_normalise(b."title") = ${normalise(query.text)} THEN 0
    WHEN binah_normalise(b."title") LIKE ${inside} THEN 1
    WHEN binah_normalise(b."author") LIKE ${inside} THEN 2
    ELSE 3 END`;
}

function score(query: SearchQuery): Prisma.Sql {
  if (query.kind === 'isbn') return Prisma.sql`0::float8`;
  return Prisma.sql`word_similarity(${normalise(query.text)}, ${SEARCH_TEXT})`;
}

type Row = {
  total: number;
  books: number;
  shops: number;
  items: Array<{
    listingId: string;
    priceXaf: number;
    condition: BookCondition;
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
    const rows = await this.prisma.$queryRaw<Row[]>(Prisma.sql`
        WITH found AS (
          -- Books first (served by Book_search_text_idx), so the text is matched once per book, not per copy.
          SELECT b."id", b."slug", b."title", b."author", ${rank(query)} AS "rank", ${score(query)} AS "score"
          FROM "Book" b
          WHERE ${matches(query)}
        ), matches AS (
          SELECT l."id" AS "listingId", l."priceXaf", l."condition", l."bookId", l."storeId",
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
          priceXaf: item.priceXaf,
        }),
      ),
    };
  }
}
