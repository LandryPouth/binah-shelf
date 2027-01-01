import { Prisma } from '../generated/prisma/client.js';
import { cardPicture, cardPictureIsCover, copyDetails, countedCopiesOf, cte, editionCovers, pageLanguages } from './in-stock-copies.js';
import { workHead } from './works.js';

/**
 * A book card as the home, the idle shelves, « Du même rayon » and « Pour vous » read it (story
 * 04-10: one card per book; story 15-14: the book is the work, all its printings): counted over all
 * its copies in stock (rule P3, approved shops only), under the title of the page's language, and
 * dated by its newest copy.
 */
export type BookCardRow = {
  /** The work (story 15-11): the id of its oldest printing. */
  workId: string;
  slug: string;
  title: string;
  author: string;
  photoUrl: string | null;
  photoIsCover: boolean;
  shopsCount: number;
  minPriceXaf: number;
  /** In no order: `toSearchCard` orders them. */
  languages: string[];
  titleLanguage: string | null;
  newestAt: Date;
};

/**
 * The works in stock as cards, the newest copy first (then by work id: the order is total), at most
 * `limit`; `where` keeps works by their stock summary row (`s`, `WorkStockSummary`, every copy),
 * `TRUE` for all. Shops, lowest price and newest copy are the summary's (story 05-06's, kept by the
 * database: the search's own). For the kept works only: the printing shown in `lang` (`workHead`),
 * the languages of their copies and their picture (`cardPicture`: the edition cover of the cheapest
 * copy that has one, the title's language first, else the cheapest copy's own picture). Every value
 * is a bound parameter.
 */
export function bookCards(where: Prisma.Sql, limit: number, lang: string): Prisma.Sql {
  return Prisma.sql`
    WITH kept AS MATERIALIZED (
      SELECT s."workId", s."shopsCount", s."minPriceXaf", s."newestAt", s."coverListingId"
      FROM "WorkStockSummary" s
      WHERE s."scope" = '*' AND ${where}
      ORDER BY s."newestAt" DESC, s."workId" DESC
      LIMIT ${limit}
    ),
    heads AS MATERIALIZED (
      SELECT k."workId", h.* FROM kept k CROSS JOIN LATERAL (${workHead(Prisma.sql`k."workId"`, [lang])}) h
    ),
    counted AS MATERIALIZED (${countedCopiesOf(cte('kept'))}),
    cover AS (SELECT "workId", "coverListingId" AS "listingId" FROM kept),
    -- Read once: joined inline, a plan without statistics (a fresh database) reads it per book.
    cover_details AS MATERIALIZED (${copyDetails(cte('cover'))}),
    edition_covers AS MATERIALIZED (${editionCovers(cte('counted'), cte('heads'))}),
    ${pageLanguages(cte('counted'))}
    SELECT k."workId", b."slug", b."title", b."author", b."language" AS "titleLanguage", ${cardPicture('ec', 'd')} AS "photoUrl", ${cardPictureIsCover('ec')} AS "photoIsCover",
           k."shopsCount", k."minPriceXaf", COALESCE(pl."languages", '{}') AS "languages", k."newestAt"
    FROM kept k
    JOIN heads b ON b."workId" = k."workId"
    LEFT JOIN cover_details d ON d."listingId" = k."coverListingId"
    LEFT JOIN edition_covers ec ON ec."workId" = k."workId"
    LEFT JOIN page_languages pl ON pl."workId" = k."workId"
    ORDER BY k."newestAt" DESC, k."workId" DESC`;
}
