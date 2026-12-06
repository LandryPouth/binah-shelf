import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { freeSlug, slugify } from '../common/slug.js';
import { Prisma } from '../generated/prisma/client.js';
import type { Rayon } from '../generated/prisma/enums.js';
import { isbn13Of } from './isbn.js';
import { toEditionOfWork, type EditionOfWork, visibleEditionWhere } from './seller-editions.service.js';
import type { SellerEditionDto } from './seller-editions.dto.js';

/*
 * Which book a shop's copy is (story 04-07, decided by the owner on 05/12/2026: no review of book
 * sheets). The shop types the book — title and author, the rest optional — or taps a book Binah
 * already knows; the copy then joins an existing work and edition, or creates them, public at
 * once. Deterministic, never merging two different books (A1):
 *   1. a valid ISBN Binah knows: that edition; a title or author that differs from its work
 *      (after `binah_normalise`) is 409 `ISBN_OTHER_BOOK` naming that book, nothing written;
 *   2. the suggestion tapped (`fromEditionId`), left unchanged: that edition;
 *   3. the oldest approved work with the same normalised title and author, or a new one; inside
 *      it, an approved edition with the same normalised publisher, year and pages (empty equals
 *      empty), or a new one.
 * Joining shared rows, a shop only fills what is empty there (language, rayon; publisher, year,
 * pages, ISBN), never replaces a value: nobody reviews, so no shop changes what another shop's
 * buyers read. Every function runs inside the caller's transaction (`listings` writes the copy in
 * the same one). Only `catalog` writes Book and BookEdition.
 */

type Tx = Prisma.TransactionClient;

/** The book as the shop typed it, trimmed (section 01 « Le livre »). */
export type BookFields = {
  title: string;
  author: string;
  publisher?: string | null;
  publishedYear?: number | null;
  /** As typed: ISBN-10 or ISBN-13, separators allowed. */
  isbn?: string | null;
  language?: string | null;
  rayon?: Rayon | null;
  pages?: number | null;
};

/** The 13 digits of a typed ISBN, null when none was typed, or 400 `ISBN_INVALID` naming `field`. Also the desk's correction (story 04-05). */
export function readIsbn(typed: string | null | undefined, field = 'edition.isbn'): string | null {
  if (typed === undefined || typed === null) return null;
  const isbn = isbn13Of(typed);
  if (!isbn)
    throw new ApiError(HttpStatus.BAD_REQUEST, 'ISBN_INVALID', 'Cet ISBN n’est pas valide : vérifiez ses chiffres (ISBN-10 ou ISBN-13).', [
      { field, rules: ['isbn'] },
    ]);
  return isbn;
}

/** A free slug for a new work's title (`livre` when the title gives none), never a client value. Unique by the database too (Book_slug_key). */
export async function bookSlug(tx: Tx, title: string, except?: string): Promise<string> {
  const base = slugify(title) || 'livre';
  const taken = await tx.book.findMany({
    where: { OR: [{ slug: base }, { slug: { startsWith: `${base}-` } }], ...(except && { NOT: { id: except } }) },
    select: { slug: true },
  });
  return freeSlug(
    base,
    taken.map((b) => b.slug),
  );
}

/** An edition with its work, as a suggestion and a 409 show it (title, author and every field the form fills). */
export const SUGGESTED_EDITION = {
  id: true,
  bookId: true,
  isbn: true,
  publisher: true,
  publishedYear: true,
  format: true,
  pages: true,
  status: true,
  book: { select: { slug: true, title: true, author: true, language: true, rayon: true, status: true } },
} satisfies Prisma.BookEditionSelect;

type SuggestedRow = Prisma.BookEditionGetPayload<{ select: typeof SUGGESTED_EDITION }>;

export function toSellerEdition(row: SuggestedRow): SellerEditionDto {
  return {
    id: row.id,
    workId: row.bookId,
    title: row.book.title,
    author: row.book.author,
    publisher: row.publisher,
    format: row.format,
    publishedYear: row.publishedYear,
    isbn: row.isbn,
    language: row.book.language,
    rayon: row.book.rayon,
    pages: row.pages,
    status: row.status === 'APPROVED' && row.book.status === 'APPROVED' ? 'APPROVED' : 'PENDING_REVIEW',
  };
}

/** 409 `ISBN_OTHER_BOOK`: the ISBN is the edition `held`, of another title or author; « C'est ce livre » fills the form with it. */
const isbnOtherBook = (held: SuggestedRow) =>
  new ApiError(HttpStatus.CONFLICT, 'ISBN_OTHER_BOOK', `Cet ISBN est celui de « ${held.book.title} » de ${held.book.author}.`, {
    edition: toSellerEdition(held),
  });

/** Whether `a` and `b` are the same text once normalised as the search normalises it (accents, case, apostrophes; spaces trimmed and collapsed). */
async function sameNormalised(tx: Tx, pairs: Array<[string, string]>): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ same: boolean }>>`
    SELECT bool_and(public.binah_normalise(btrim(regexp_replace(a, '\\s+', ' ', 'g'))) = public.binah_normalise(btrim(regexp_replace(b, '\\s+', ' ', 'g')))) AS "same"
    FROM unnest(${pairs.map((p) => p[0])}::text[], ${pairs.map((p) => p[1])}::text[]) AS t(a, b)`;
  return rows[0]?.same === true;
}

/** Fills, on the work `bookId` and the edition `editionId`, only the fields that are empty there with what the shop typed. */
async function fillBlanks(tx: Tx, bookId: string, editionId: string, book: BookFields, isbn: string | null): Promise<void> {
  const work: Array<['language' | 'rayon', string | null | undefined]> = [
    ['language', book.language],
    ['rayon', book.rayon],
  ];
  for (const [field, value] of work)
    if (value !== undefined && value !== null) await tx.book.updateMany({ where: { id: bookId, [field]: null }, data: { [field]: value } });
  const edition: Array<['publisher' | 'publishedYear' | 'pages' | 'isbn', string | number | null | undefined]> = [
    ['publisher', book.publisher],
    ['publishedYear', book.publishedYear],
    ['pages', book.pages],
    ['isbn', isbn],
  ];
  for (const [field, value] of edition)
    if (value !== undefined && value !== null) await tx.bookEdition.updateMany({ where: { id: editionId, [field]: null }, data: { [field]: value } });
}

/** The edition `id`, read with its work, locked `FOR KEY SHARE` first so an edit's orphan cleanup cannot delete it under the copy. */
async function lockedEdition(tx: Tx, id: string, where: Prisma.BookEditionWhereInput): Promise<SuggestedRow | null> {
  await tx.$queryRaw`SELECT 1 FROM "BookEdition" WHERE "id" = ${id}::uuid FOR KEY SHARE`;
  return tx.bookEdition.findFirst({ where: { ...where, id }, select: SUGGESTED_EDITION });
}

/** 409 `ISBN_OTHER_BOOK`, naming the book only when the shop may see it (a reference still pending stays unnamed). */
async function isbnOtherBookFor(tx: Tx, storeId: string, held: SuggestedRow): Promise<ApiError> {
  if (await tx.bookEdition.findFirst({ where: { ...visibleEditionWhere(storeId), id: held.id }, select: { id: true } })) return isbnOtherBook(held);
  return new ApiError(HttpStatus.CONFLICT, 'ISBN_OTHER_BOOK', 'Cet ISBN est celui d’un autre livre.');
}

/**
 * Rule 1: the edition holding `isbn` (a refused one holds none), or null. An edit (`leaving`) that
 * corrects the title or author of the copy's own edition, made by a shop and holding no other
 * copy, is not another book: that edition gives its ISBN up (it is deleted once left,
 * `removeIfOrphan`) and the copy moves where rule 3 puts it, the ISBN carried.
 */
async function byIsbn(tx: Tx, storeId: string, isbn: string, book: BookFields, leaving?: LeftCopy): Promise<SuggestedRow | null> {
  const [row] = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "BookEdition" WHERE "isbn" = ${isbn} FOR KEY SHARE`;
  if (!row) return null;
  const held = await tx.bookEdition.findUniqueOrThrow({ where: { id: row.id }, select: SUGGESTED_EDITION });
  if (
    await sameNormalised(tx, [
      [book.title, held.book.title],
      [book.author, held.book.author],
    ])
  )
    return held;
  if (leaving && held.id === leaving.editionId && (await ownedAlone(tx, held.id, leaving.listingId))) {
    await tx.bookEdition.update({ where: { id: held.id }, data: { isbn: null } });
    return null;
  }
  throw await isbnOtherBookFor(tx, storeId, held);
}

/** Whether the shop `storeId` made the edition `editionId`. */
async function ownEdition(tx: Tx, storeId: string, editionId: string): Promise<boolean> {
  return (await tx.bookEdition.count({ where: { id: editionId, proposedByStoreId: storeId } })) === 1;
}

/** Whether the edition `editionId` was made by a shop and holds no copy but `listingId`. */
async function ownedAlone(tx: Tx, editionId: string, listingId: string): Promise<boolean> {
  const edition = await tx.bookEdition.findUniqueOrThrow({ where: { id: editionId }, select: { proposedByStoreId: true } });
  return edition.proposedByStoreId !== null && (await tx.listing.count({ where: { editionId, NOT: { id: listingId } } })) === 0;
}

/** Rule 2: the suggestion `fromEditionId`, when the shop may see it and title, author, publisher, year, ISBN and pages are as it has them. */
async function bySuggestion(tx: Tx, storeId: string, fromEditionId: string, book: BookFields, isbn: string | null): Promise<SuggestedRow | null> {
  const edition = await lockedEdition(tx, fromEditionId, visibleEditionWhere(storeId));
  if (!edition) return null;
  const unchanged =
    edition.book.title === book.title &&
    edition.book.author === book.author &&
    edition.publisher === (book.publisher ?? null) &&
    edition.publishedYear === (book.publishedYear ?? null) &&
    edition.isbn === isbn &&
    edition.pages === (book.pages ?? null);
  return unchanged ? edition : null;
}

/**
 * Rule 3: the oldest approved work of this normalised title and author, or a new one (approved:
 * public with its first copy). The work found is locked `FOR UPDATE`: an edition added to it
 * locks it so too (trigger `BookEdition_search_text`), and two shops adding editions to one work
 * at once must queue, not each hold a share the other's trigger waits on.
 */
async function workOf(tx: Tx, book: BookFields): Promise<{ id: string; created: boolean }> {
  const [found] = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Book"
    WHERE "searchTitle" = public.binah_normalise(${book.title}) AND "searchAuthor" = public.binah_normalise(${book.author})
      AND "status" = 'APPROVED'::"ReferenceStatus"
    ORDER BY "createdAt", "id"
    LIMIT 1
    FOR UPDATE`;
  if (found) return { id: found.id, created: false };
  const created = await tx.book.create({
    data: {
      slug: await bookSlug(tx, book.title),
      title: book.title,
      author: book.author,
      language: book.language ?? null,
      rayon: book.rayon ?? null,
      status: 'APPROVED',
    },
    select: { id: true },
  });
  return { id: created.id, created: true };
}

/**
 * Rule 3 inside the work `bookId`: an approved edition with the same normalised publisher, the
 * same year and pages (an empty field equals an empty one), and no other ISBN; or a new one,
 * approved, recording the creating shop (`proposedByStoreId`, never shown).
 */
async function editionOf(tx: Tx, storeId: string, bookId: string, book: BookFields, isbn: string | null): Promise<string> {
  const publisher = book.publisher ?? null;
  const year = book.publishedYear ?? null;
  const pages = book.pages ?? null;
  const [found] = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "BookEdition"
    WHERE "bookId" = ${bookId}::uuid AND "status" = 'APPROVED'::"ReferenceStatus"
      AND public.binah_normalise("publisher") IS NOT DISTINCT FROM public.binah_normalise(${publisher}::text)
      AND "publishedYear" IS NOT DISTINCT FROM ${year}::int
      AND "pages" IS NOT DISTINCT FROM ${pages}::int
      AND (${isbn}::text IS NULL OR "isbn" IS NULL)
    ORDER BY "createdAt", "id"
    LIMIT 1
    FOR KEY SHARE`;
  if (found) return found.id;
  const created = await tx.bookEdition.create({
    data: { bookId, isbn, publisher, publishedYear: year, pages, status: 'APPROVED', proposedByStoreId: storeId },
    select: { id: true },
  });
  return created.id;
}

/** The copy an edit moves (story 04-07): its id, and the edition and work it is on before the edit. */
export type LeftCopy = { listingId: string; editionId: string; bookId: string };

/**
 * An edit of a copy staying on its work `bookId`: the language and rayon typed. A work a shop
 * made, holding no other copy, takes them; a work shared with other copies (or the catalogue's
 * own) keeps what it has, and a different value asked is 409 `BOOK_SHARED` naming the field,
 * never silently ignored. A blank asked, or a blank there, is the fill-only rule (`fillBlanks`).
 */
async function setOwnWork(tx: Tx, bookId: string, listingId: string, book: BookFields): Promise<void> {
  // The lock `workOf` takes: a shop joining this work at the same instant queues behind the count (review 04-07 round 2, P3-C).
  await tx.$queryRaw`SELECT 1 FROM "Book" WHERE "id" = ${bookId}::uuid FOR UPDATE`;
  const work = await tx.book.findUniqueOrThrow({ where: { id: bookId }, select: { language: true, rayon: true } });
  const asked = (['language', 'rayon'] as const).filter((field) => book[field] !== undefined && book[field] !== null && book[field] !== work[field]);
  if (!asked.length) return;
  const catalogueEditions = await tx.bookEdition.count({ where: { bookId, proposedByStoreId: null } });
  const others = await tx.listing.count({ where: { bookId, NOT: { id: listingId } } });
  if (catalogueEditions === 0 && others === 0) {
    await tx.book.update({ where: { id: bookId }, data: Object.fromEntries(asked.map((field) => [field, book[field]])) });
    return;
  }
  const shared = asked.filter((field) => work[field] !== null);
  if (shared.length)
    throw new ApiError(
      HttpStatus.CONFLICT,
      'BOOK_SHARED',
      'D’autres boutiques vendent ce livre : sa langue et son rayon restent ceux de sa fiche.',
      shared.map((field) => ({ field: `book.${field}`, rules: ['shared'] })),
    );
}

/**
 * The edition (and its work) a copy of the shop `storeId` joins for `book`, created when Binah
 * does not know it, inside `tx` (the rules above). `fromEditionId` is only a hint: an unknown
 * one, or one the shop may not see, is ignored. Blanks of a joined work or edition are filled
 * with the typed values; nothing set is replaced. A new ISBN created at the same instant by
 * another shop fails on the unique index (P2002): the caller runs its transaction again, which
 * then finds it (rule 1).
 */
export async function resolveBook(tx: Tx, storeId: string, book: BookFields, fromEditionId?: string, leaving?: LeftCopy): Promise<EditionOfWork> {
  const isbn = readIsbn(book.isbn, 'book.isbn');
  const known =
    (isbn && (await byIsbn(tx, storeId, isbn, book, leaving))) || (fromEditionId && (await bySuggestion(tx, storeId, fromEditionId, book, isbn))) || null;
  let bookId: string;
  let editionId: string;
  if (known) {
    bookId = known.bookId;
    editionId = known.id;
  } else {
    const work = await workOf(tx, book);
    bookId = work.id;
    editionId = await editionOf(tx, storeId, bookId, book, isbn);
  }
  if (leaving && bookId === leaving.bookId) await setOwnWork(tx, bookId, leaving.listingId, book);
  // Another shop's reference still pending (04-04 data) is joined as it is: its blanks are its shop's to fill (review 04-07 round 2, P3-D).
  const othersPending = known?.status === 'PENDING_REVIEW' && !(await ownEdition(tx, storeId, editionId));
  if (!othersPending) await fillBlanks(tx, bookId, editionId, book, isbn);
  const edition = await tx.bookEdition.findUniqueOrThrow({
    where: { id: editionId },
    select: { id: true, bookId: true, status: true, book: { select: { slug: true, title: true, status: true } } },
  });
  return toEditionOfWork(edition);
}

/**
 * Before a copy may leave the edition `editionId` (an edit of its book, story 04-07): that edition
 * locked `FOR UPDATE`, before the copy, in the order the desk takes them (04-05: the edition, then
 * its copies), so a desk decision on it comes wholly before or after the edit, and the edit's
 * cleanup (`removeIfOrphan`) already holds it.
 */
export async function lockLeftEdition(tx: Tx, editionId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "BookEdition" WHERE "id" = ${editionId}::uuid FOR UPDATE`;
}

/**
 * After a copy left the edition `editionId` (story 04-07, an edit of its book): that edition,
 * then its work, deleted when a shop created it and no copy at all is left on it. The catalogue's
 * own references (no creating shop) always stay. Locked `FOR UPDATE` before the count, in the
 * caller's transaction: a copy another shop is adding to it at that instant (its key share)
 * makes the lock wait, and the count then sees it.
 */
export async function removeIfOrphan(tx: Tx, editionId: string, bookId: string): Promise<void> {
  const [edition] = await tx.$queryRaw<Array<{ proposedByStoreId: string | null }>>`
    SELECT "proposedByStoreId" FROM "BookEdition" WHERE "id" = ${editionId}::uuid FOR UPDATE`;
  if (edition?.proposedByStoreId && (await tx.listing.count({ where: { editionId } })) === 0) {
    await tx.bookEdition.updateMany({ where: { duplicateOfEditionId: editionId }, data: { duplicateOfEditionId: null } });
    await tx.bookEdition.delete({ where: { id: editionId } });
  }
  await tx.$queryRaw`SELECT 1 FROM "Book" WHERE "id" = ${bookId}::uuid FOR UPDATE`;
  // A work goes only when none of its editions is the catalogue's own and no copy names it (its shop-made editions, empty, go with it).
  const catalogueEditions = await tx.bookEdition.count({ where: { bookId, proposedByStoreId: null } });
  if (catalogueEditions === 0 && (await tx.listing.count({ where: { bookId } })) === 0) await tx.book.deleteMany({ where: { id: bookId } });
}
