import { Prisma } from '../generated/prisma/client.js';
import { copyDetails, cte, inStockCopyRows } from './in-stock-copies.js';

/**
 * A book card as the home and the book page's rail read it (story 04-10, décidé par le
 * propriétaire le 05/12/2026: one card per book): the book, counted over all its copies in
 * stock (rule P3, approved shops only, read through the catalog's seam), and its newest copy's
 * publication, which dates it.
 */
export type BookCardRow = {
  bookId: string;
  slug: string;
  title: string;
  author: string;
  photoUrl: string | null;
  shopsCount: number;
  minPriceXaf: number;
  newestAt: Date;
};

/**
 * The books in stock as cards, the newest copy first (then by book id: the order is total), at
 * most `limit`; `where` keeps books by their `Book` row (`b`), `TRUE` for all. Each book once:
 * its distinct shops, its lowest price, and the main photo of its cheapest copy (then the
 * oldest, then by id), so the picture and the « dès » price are the same copy's. The grouping
 * reads narrow copy rows (shop ids, no shop details: review P3-3); the photo is read for the
 * kept books' cover copies only. Every value is a bound parameter.
 */
export function bookCards(where: Prisma.Sql, limit: number): Prisma.Sql {
  return Prisma.sql`
    WITH stock AS (${inStockCopyRows()}),
    per_book AS (
      SELECT c."bookId", count(DISTINCT c."storeId")::int AS "shopsCount", min(c."priceXaf")::int AS "minPriceXaf", max(c."createdAt") AS "newestAt"
      FROM stock c
      JOIN "Book" b ON b."id" = c."bookId"
      WHERE ${where}
      GROUP BY c."bookId"
    ),
    kept AS (SELECT * FROM per_book ORDER BY "newestAt" DESC, "bookId" DESC LIMIT ${limit}),
    cover AS (
      SELECT DISTINCT ON (c."bookId") c."bookId", c."listingId"
      FROM stock c
      WHERE c."bookId" IN (SELECT "bookId" FROM kept)
      ORDER BY c."bookId", c."priceXaf", c."createdAt", c."listingId"
    ),
    -- Read once: joined inline, a plan without statistics (a fresh database) reads it per book.
    cover_details AS MATERIALIZED (${copyDetails(cte('cover'))})
    SELECT k."bookId", b."slug", b."title", b."author", d."photoUrl", k."shopsCount", k."minPriceXaf", k."newestAt"
    FROM kept k
    JOIN "Book" b ON b."id" = k."bookId"
    LEFT JOIN cover cv ON cv."bookId" = k."bookId"
    LEFT JOIN cover_details d ON d."listingId" = cv."listingId"
    ORDER BY k."newestAt" DESC, k."bookId" DESC`;
}
