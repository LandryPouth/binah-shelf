import { Prisma } from '../generated/prisma/client.js';
import type { Rayon } from '../generated/prisma/enums.js';
import { bookCards, type BookCardRow } from './book-cards.js';
import { inStockCopyDetails, shopIsApproved } from './in-stock-copies.js';
import type { BookCardDto } from './search.dto.js';
import { toCard } from './search.service.js';

/**
 * What the connected home (story 11-07, module `home`) reads of the catalogue, through
 * `catalog/public`: the books behind the reader's copies (shelf, orders) and the books they opened,
 * the books in stock its rules choose from, their cards (story 15-01's picture rule), and the new
 * copies of the reader's shops. Read-only; every value a bound parameter; the in-stock rule (P3) and
 * the approved-shop rule are the seam's (`in-stock-copies.ts`). `db` is the caller's client or
 * transaction (the home bounds its statements).
 */
type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** A book as the home's rules read it: its rayon and its author, normalised (`searchAuthor`). */
export type HomeBookFact = { bookId: string; slug: string; title: string; rayon: Rayon | null; authorKey: string };

/** The book behind a copy, and its shop when the shop is approved (a reader may see it). */
export type HomeCopyFact = HomeBookFact & { listingId: string; storeId: string | null };

/** The books of `listingIds` (any status: a copy sold out or withdrawn still says what the reader liked). */
export async function booksOfCopies(db: Db, listingIds: readonly string[]): Promise<HomeCopyFact[]> {
  if (listingIds.length === 0) return [];
  return db.$queryRaw<HomeCopyFact[]>(Prisma.sql`
    SELECT l."id" AS "listingId", b."id" AS "bookId", b."slug", b."title", b."rayon"::text AS "rayon",
           COALESCE(b."searchAuthor", '') AS "authorKey",
           CASE WHEN ${shopIsApproved(Prisma.sql`l."storeId"`)} THEN l."storeId" END AS "storeId"
    FROM "Listing" l
    JOIN "Book" b ON b."id" = l."bookId"
    WHERE l."id" = ANY(${[...listingIds]}::uuid[])`);
}

/** The facts of `bookIds` (the books a reader opened). */
export async function bookFactsOf(db: Db, bookIds: readonly string[]): Promise<HomeBookFact[]> {
  if (bookIds.length === 0) return [];
  return db.$queryRaw<HomeBookFact[]>(Prisma.sql`
    SELECT b."id" AS "bookId", b."slug", b."title", b."rayon"::text AS "rayon", COALESCE(b."searchAuthor", '') AS "authorKey"
    FROM "Book" b
    WHERE b."id" = ANY(${[...bookIds]}::uuid[])`);
}

/** Which books in stock the rules may choose from: any of these, never an excluded one. */
export type PickPool = {
  rayons: readonly Rayon[];
  authorKeys: readonly string[];
  english: boolean;
  used: boolean;
  excludedBookIds: readonly string[];
  limit: number;
  /** When the picks' week began: copies published since then do not move a book in the pool. */
  weekStart: Date;
};

/** A book in stock as the rules rank it (`home/picks.rules.ts`'s `Candidate`). */
export type PickCandidateRow = {
  bookId: string;
  rayon: Rayon | null;
  language: string | null;
  authorKey: string;
  hasUsed: boolean;
  newestAt: Date;
  settledAt: Date | null;
};

/**
 * The books in stock meeting at least one part of `pool`, at most `pool.limit`, each once, with
 * whether a used copy of it is in stock. `settledAt` is its newest copy in stock published before
 * `pool.weekStart` (null when all arrived since), and `hasUsed` reads those copies when there are
 * some: what the week's picks rank on does not move during the week. The pool takes the books
 * settled before the week first (the most recently settled first), then this week's arrivals, so
 * new stock never pushes a settled book out of it (review 11-07 round 1). Nothing to look for: none.
 */
export async function pickCandidates(db: Db, pool: PickPool): Promise<PickCandidateRow[]> {
  const meets: Prisma.Sql[] = [];
  if (pool.rayons.length > 0) meets.push(Prisma.sql`b."rayon"::text = ANY(${[...pool.rayons]}::text[])`);
  const authors = pool.authorKeys.filter((key) => key !== '');
  if (authors.length > 0) meets.push(Prisma.sql`b."searchAuthor" = ANY(${authors}::text[])`);
  if (pool.english) meets.push(Prisma.sql`b."language" = 'en'`);
  if (pool.used) meets.push(Prisma.sql`bool_or(c."condition" <> 'NEW')`);
  if (meets.length === 0) return [];
  // Per book first, so « a used copy in stock » is about the book's copies; then the pool's tests.
  return db.$queryRaw<PickCandidateRow[]>(Prisma.sql`
    WITH stock AS (${inStockCopyDetails()})
    SELECT b."id" AS "bookId", b."rayon"::text AS "rayon", b."language", COALESCE(b."searchAuthor", '') AS "authorKey",
           COALESCE(bool_or(c."condition" <> 'NEW') FILTER (WHERE c."createdAt" < ${pool.weekStart}), bool_or(c."condition" <> 'NEW')) AS "hasUsed",
           max(c."createdAt") AS "newestAt",
           max(c."createdAt") FILTER (WHERE c."createdAt" < ${pool.weekStart}) AS "settledAt"
    FROM stock c
    JOIN "Book" b ON b."id" = c."bookId"
    WHERE NOT (b."id" = ANY(${[...pool.excludedBookIds]}::uuid[]))
    GROUP BY b."id"
    HAVING ${Prisma.join(meets, ' OR ')}
    ORDER BY max(c."createdAt") FILTER (WHERE c."createdAt" < ${pool.weekStart}) DESC NULLS LAST, b."id" DESC
    LIMIT ${pool.limit}`);
}

/**
 * The cards of `bookIds` still in stock (story 04-10's card, 15-01's picture), in the order asked;
 * a book sold out since is left out.
 */
export async function bookCardsOf(db: Db, bookIds: readonly string[]): Promise<Map<string, BookCardDto>> {
  if (bookIds.length === 0) return new Map();
  const rows = await db.$queryRaw<BookCardRow[]>(bookCards(Prisma.sql`b."id" = ANY(${[...bookIds]}::uuid[])`, bookIds.length));
  return new Map(rows.map((row) => [row.bookId, toCard(row)]));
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
