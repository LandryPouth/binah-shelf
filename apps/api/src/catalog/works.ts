import { Prisma } from '../generated/prisma/client.js';
import type { Locale, Rayon } from '../generated/prisma/enums.js';

/*
 * Story 15-11: one book, one result. A `Book` is a printing (a work as printed in one language); the
 * printings with the same compared title and author are one work, grouped by the database
 * (`Book.workId`, the id of its oldest printing; migration 20261230120000_one_book_one_result),
 * never merged. What the app reads or locks of a work, one place each.
 */

type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** The work of the book `bookId` (an SQL expression): null for an unknown book. */
export const workOfBook = (bookId: string) => Prisma.sql`(SELECT "workId" FROM "Book" WHERE "id" = ${bookId}::uuid)`;

/** The ids of every printing of the work of `bookId`, itself included. */
export const booksOfWork = (bookId: string) => Prisma.sql`SELECT "id" FROM "Book" WHERE "workId" = ${workOfBook(bookId)}`;

/**
 * The order in which a work's printings are preferred for what a reader is shown (title, author,
 * address): of the first of `languages` it has, then the next, then the oldest. Unqualified columns
 * of "Book".
 */
export function headOrder(languages: ReadonlyArray<string | null>): Prisma.Sql {
  const wanted = [...new Set(languages.filter((language): language is string => language !== null))];
  if (wanted.length === 0) return Prisma.sql`"createdAt", "id"`;
  const cases = wanted.map((language, i) => Prisma.sql`WHEN "language" = ${language} THEN ${i}::int`);
  return Prisma.sql`CASE ${Prisma.join(cases, ' ')} ELSE ${wanted.length}::int END, "createdAt", "id"`;
}

/** The printing of the work `workId` (an SQL expression) a reader is shown, in the order of `headOrder`. One row. */
export function workHead(workId: Prisma.Sql, languages: ReadonlyArray<string | null>): Prisma.Sql {
  return Prisma.sql`SELECT "id", "slug", "title", "author", "language", "workKey", "searchTitle" FROM "Book" WHERE "workId" = ${workId} ORDER BY ${headOrder(languages)} LIMIT 1`;
}

/** A printing as the book page reads it: its own fields, and its work's rayon. */
export type Printing = {
  id: string;
  slug: string;
  title: string;
  author: string;
  language: string | null;
  rayon: Rayon | null;
  /** The key of its title and author (story 15-12: a work can hold two titles). */
  workKey: string | null;
  /** The compared author; null: it names nobody. */
  workAuthor: string | null;
  summary: string | null;
  summaryLang: Locale | null;
};

/** Every printing of the work of the book at `/books/{slug}`, the oldest first; none for an unknown address. */
export function printingsOfSlug(slug: string): Prisma.Sql {
  return Prisma.sql`SELECT p."id", p."slug", p."title", p."author", p."language", p."workRayon" AS "rayon", p."workKey", p."workAuthor", p."summary", p."summaryLang"
    FROM "Book" b JOIN "Book" p ON p."workId" = b."workId" WHERE b."slug" = ${slug}
    ORDER BY p."createdAt", p."id"`;
}

/** Whether the books `a` and `b` are printings of one work. */
export async function sameWork(db: Db, a: string, b: string): Promise<boolean> {
  const [row] = await db.$queryRaw<Array<{ same: boolean | null }>>(Prisma.sql`SELECT ${workOfBook(a)} = ${workOfBook(b)} AS "same"`);
  return row?.same === true;
}

/**
 * Whether the title and author typed name the work of the book `bookId`, compared as the publish
 * groups printings (the work's key); a book that has none (its author names nobody) is compared on
 * its exact normalised title and author.
 */
export async function isWork(db: Db, bookId: string, title: string, author: string | null): Promise<boolean> {
  const [row] = await db.$queryRaw<Array<{ same: boolean | null }>>(Prisma.sql`
    SELECT CASE WHEN b."workKey" IS NULL
        THEN public.binah_normalise(${title}) = b."searchTitle" AND public.binah_normalise(${author}::text) IS NOT DISTINCT FROM b."searchAuthor"
        ELSE public.binah_work_key(${title}, ${author}::text) = b."workKey" END AS "same"
    FROM "Book" b WHERE b."id" = ${bookId}::uuid`);
  return row?.same === true;
}

/** Whether the title and author typed are those of a printing of the book `bookId`'s work: its other title too (story 15-12). */
export async function isPrintingOfWork(db: Db, bookId: string, title: string, author: string | null): Promise<boolean> {
  const [row] = await db.$queryRaw<Array<{ same: boolean }>>(Prisma.sql`
    SELECT EXISTS (SELECT 1 FROM "Book" b JOIN "Book" p ON p."workId" = b."workId"
      WHERE b."id" = ${bookId}::uuid AND p."workKey" = public.binah_work_key(${title}, ${author}::text)) AS "same"`);
  return row?.same === true;
}

/**
 * The locks of the works a transaction is about to write, taken together, in key order, before its
 * first lock or write of a "Book" (the migration's header: the one lock order): the works of
 * `bookIds` (left or joined; missing ones skipped) and of the title and author it types. Held until
 * the transaction ends; the triggers take them again.
 */
export async function lockWorks(
  tx: Pick<Prisma.TransactionClient, '$executeRaw'>,
  bookIds: ReadonlyArray<string | null | undefined>,
  typed?: { title: string; author: string },
): Promise<void> {
  const ids = [...new Set(bookIds.filter((id): id is string => !!id))];
  await tx.$executeRaw`SELECT public.binah_lock_works(${ids}::uuid[], ${typed?.title ?? null}::text, ${typed?.author ?? null}::text)`;
}

/** The work of each of the books `bookIds` as it is now (story 15-12: two titles can stop being one book). Gone books are left out. */
export async function worksOfBooks(db: Db, bookIds: string[]): Promise<Map<string, string>> {
  if (bookIds.length === 0) return new Map();
  const rows = await db.$queryRaw<Array<{ id: string; workId: string }>>`
    SELECT "id", "workId" FROM "Book" WHERE "id" = ANY (${bookIds}::uuid[])`;
  return new Map(rows.map((row) => [row.id, row.workId]));
}
