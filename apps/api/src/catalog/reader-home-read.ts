import { Prisma } from '../generated/prisma/client.js';
import type { Rayon } from '../generated/prisma/enums.js';
import { bookCards, type BookCardRow } from './book-cards.js';
import { conditionMask } from './book-stock-summary.js';
import { inStockCopyDetails, shopIsApproved } from './in-stock-copies.js';
import { CONDITIONS } from './search-filters.js';
import type { BookCardDto, PageLanguage } from './search.dto.js';
import { toSearchCard } from './search.service.js';

/**
 * What the connected home (story 11-07, module `home`) reads of the catalogue, through
 * `catalog/public`: the books behind the reader's copies (shelf, orders) and the books they opened,
 * the books in stock its rules choose from, their cards (story 15-01's picture rule), and the new
 * copies of the reader's shops. Read-only; every value a bound parameter; the in-stock rule (P3) and
 * the approved-shop rule are the seam's (`in-stock-copies.ts`). `db` is the caller's client or
 * transaction (the home bounds its statements).
 */
type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;

/**
 * A book as the home's rules read it: its printing, its work (story 15-14: one book, all its
 * printings), the work's rayon and its compared author, written any way (`workAuthor`).
 */
export type HomeBookFact = { bookId: string; workId: string; slug: string; title: string; rayon: Rayon | null; authorKey: string };

/** The compared author of the `Book` row `b`, as the live search's author rows group it. */
const AUTHOR_KEY = Prisma.sql`COALESCE(b."workAuthor", b."searchAuthor", '')`;

/** The book behind a copy, and its shop when the shop is approved (a reader may see it). */
export type HomeCopyFact = HomeBookFact & { listingId: string; storeId: string | null };

/** The books of `listingIds` (any status: a copy sold out or withdrawn still says what the reader liked). */
export async function booksOfCopies(db: Db, listingIds: readonly string[]): Promise<HomeCopyFact[]> {
  if (listingIds.length === 0) return [];
  return db.$queryRaw<HomeCopyFact[]>(Prisma.sql`
    SELECT l."id" AS "listingId", b."id" AS "bookId", b."workId", b."slug", b."title", b."workRayon"::text AS "rayon",
           ${AUTHOR_KEY} AS "authorKey",
           CASE WHEN ${shopIsApproved(Prisma.sql`l."storeId"`)} THEN l."storeId" END AS "storeId"
    FROM "Listing" l
    JOIN "Book" b ON b."id" = l."bookId"
    WHERE l."id" = ANY(${[...listingIds]}::uuid[])`);
}

/** The facts of `bookIds` (the books a reader opened). */
export async function bookFactsOf(db: Db, bookIds: readonly string[]): Promise<HomeBookFact[]> {
  if (bookIds.length === 0) return [];
  return db.$queryRaw<HomeBookFact[]>(Prisma.sql`
    SELECT b."id" AS "bookId", b."workId", b."slug", b."title", b."workRayon"::text AS "rayon", ${AUTHOR_KEY} AS "authorKey"
    FROM "Book" b
    WHERE b."id" = ANY(${[...bookIds]}::uuid[])`);
}

/**
 * Which books in stock the rules may choose from: any of these, never an excluded one. Each part is
 * one signal, as `home/picks.rules.ts` counts them: a rayon chosen as a taste and the same rayon on
 * the shelf are two (`tasteRayons`, `rayons`).
 */
export type PickPool = {
  tasteRayons: readonly Rayon[];
  rayons: readonly Rayon[];
  authorKeys: readonly string[];
  english: boolean;
  used: boolean;
  /** Books never to choose, by work id (story 15-14): kept or bought, under either title. */
  excludedBookIds: readonly string[];
  /**
   * Which books come first when more meet the pool than `limit`: `signals`, the most parts met
   * (« Pour vous »); `author`, a book of one of `authorKeys` (« Parce que vous avez aimé … »);
   * then, either way, the most recent arrival.
   */
  order: 'signals' | 'author';
  limit: number;
};

/** A book in stock as the rules rank it (`home/picks.rules.ts`'s `Candidate`): `bookId` is the work's id. */
export type PickCandidateRow = {
  bookId: string;
  rayon: Rayon | null;
  hasEnglish: boolean;
  authorKey: string;
  hasUsed: boolean;
  newestAt: Date;
};

/** 1 when `test` holds, else 0 (a NULL rayon or author meets nothing). */
const one = (test: Prisma.Sql) => Prisma.sql`(CASE WHEN ${test} THEN 1 ELSE 0 END)`;

/**
 * The books in stock (works, story 15-14) meeting at least one part of `pool`, each once: at most
 * `pool.limit`, the best by `pool.order` (review 11-07 round 3: ranked in SQL before the limit, so an
 * older book meeting more signals is never cut for newer ones meeting fewer). Nothing to look for:
 * none. Read from the stock summary: « used » is a condition other than new, « English » a row of
 * the `en` scope, which exists only with an English copy in stock. The author is the oldest
 * printing's.
 */
export async function pickCandidates(db: Db, pool: PickPool): Promise<PickCandidateRow[]> {
  const hasUsed = Prisma.sql`(s."conditionBits" & ${conditionMask(CONDITIONS.filter((condition) => condition !== 'NEW'))}) <> 0`;
  const hasEnglish = Prisma.sql`en."workId" IS NOT NULL`;
  const parts: Prisma.Sql[] = [];
  if (pool.tasteRayons.length > 0) parts.push(Prisma.sql`s."rayon"::text = ANY(${[...pool.tasteRayons]}::text[])`);
  if (pool.rayons.length > 0) parts.push(Prisma.sql`s."rayon"::text = ANY(${[...pool.rayons]}::text[])`);
  const authors = pool.authorKeys.filter((key) => key !== '');
  const byAuthor = authors.length > 0 ? Prisma.sql`${AUTHOR_KEY} = ANY(${authors}::text[])` : null;
  if (byAuthor) parts.push(byAuthor);
  if (pool.english) parts.push(hasEnglish);
  if (pool.used) parts.push(hasUsed);
  if (parts.length === 0) return [];
  const first =
    pool.order === 'author'
      ? byAuthor
        ? one(byAuthor)
        : Prisma.sql`0`
      : Prisma.join(
          parts.map((part) => one(part)),
          ' + ',
        );
  return db.$queryRaw<PickCandidateRow[]>(Prisma.sql`
    SELECT s."workId" AS "bookId", s."rayon"::text AS "rayon", ${hasEnglish} AS "hasEnglish", ${AUTHOR_KEY} AS "authorKey",
           ${hasUsed} AS "hasUsed", s."newestAt"
    FROM "WorkStockSummary" s
    JOIN "Book" b ON b."id" = s."workId"
    LEFT JOIN "WorkStockSummary" en ON en."workId" = s."workId" AND en."scope" = 'en'
    WHERE s."scope" = '*' AND NOT (s."workId" = ANY(${[...pool.excludedBookIds]}::uuid[]))
      AND (${Prisma.join(parts, ' OR ')})
    ORDER BY ${first} DESC, s."newestAt" DESC, s."workId" DESC
    LIMIT ${pool.limit}`);
}

/**
 * The cards of the works `workIds` still in stock (story 04-10's card, 15-01's picture), titled in
 * `lang`, by work id; a book sold out since is left out.
 */
export async function bookCardsOf(db: Db, workIds: readonly string[], lang: PageLanguage): Promise<Map<string, BookCardDto>> {
  if (workIds.length === 0) return new Map();
  const rows = await db.$queryRaw<BookCardRow[]>(bookCards(Prisma.sql`s."workId" = ANY(${[...workIds]}::uuid[])`, workIds.length, lang));
  return new Map(rows.map((row) => [row.workId, toSearchCard(row, lang)]));
}

/** A shop of the reader's, as « Vos libraires » shows it: its copies published since `since` and in stock. */
export type ShopArrivals = { storeId: string; slug: string; name: string; arrivals: number };

/** The approved shops of `storeIds` with their new copies in stock since `since` (0 when none). */
export async function shopArrivals(db: Db, storeIds: readonly string[], since: Date): Promise<ShopArrivals[]> {
  if (storeIds.length === 0) return [];
  return db.$queryRaw<ShopArrivals[]>(Prisma.sql`
    WITH stock AS (${inStockCopyDetails()})
    SELECT s."id" AS "storeId", s."slug", s."name",
           (SELECT count(*)::int FROM stock c WHERE c."storeSlug" = s."slug" AND c."createdAt" >= ${since}) AS "arrivals"
    FROM "Store" s
    WHERE s."id" = ANY(${[...storeIds]}::uuid[]) AND ${shopIsApproved(Prisma.sql`s."id"`)}`);
}
