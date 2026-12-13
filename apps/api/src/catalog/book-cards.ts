import { Prisma } from '../generated/prisma/client.js';
import { cardPicture, cardPictureIsCover, copyDetails, cte, editionCovers, inStockCopyRows } from './in-stock-copies.js';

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
  photoIsCover: boolean;
  shopsCount: number;
  minPriceXaf: number;
  newestAt: Date;
};

/**
 * The books in stock as cards, the newest copy first (then by book id: the order is total), at
 * most `limit`; `where` keeps books by their `Book` row (`b`), `TRUE` for all. Each book once:
 * its distinct shops, its lowest price, and its picture (`cardPicture`, story 15-01): the edition
 * cover of its cheapest copy that has one, else the own picture of its cheapest copy (then the
 * oldest, then by id). The grouping reads narrow copy rows (shop ids, no shop details: review
 * P3-3); the pictures are read for the kept books only. Every value is a bound parameter.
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
    cover_details AS MATERIALIZED (${copyDetails(cte('cover'))}),
    kept_copies AS (SELECT c.* FROM stock c WHERE c."bookId" IN (SELECT "bookId" FROM kept)),
    edition_covers AS MATERIALIZED (${editionCovers(cte('kept_copies'))})
    SELECT k."bookId", b."slug", b."title", b."author", ${cardPicture('ec', 'd')} AS "photoUrl", ${cardPictureIsCover('ec')} AS "photoIsCover", k."shopsCount", k."minPriceXaf", k."newestAt"
    FROM kept k
    JOIN "Book" b ON b."id" = k."bookId"
    LEFT JOIN cover cv ON cv."bookId" = k."bookId"
    LEFT JOIN cover_details d ON d."listingId" = cv."listingId"
    LEFT JOIN edition_covers ec ON ec."bookId" = k."bookId"
    ORDER BY k."newestAt" DESC, k."bookId" DESC`;
}
