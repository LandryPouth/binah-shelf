import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { freeSlug, slugify } from '../common/slug.js';
import { Prisma } from '../generated/prisma/client.js';
import type { BookFactsSource, Rayon } from '../generated/prisma/enums.js';
import { isbn13Of } from './isbn.js';
import { toEditionOfWork, type EditionOfWork } from './seller-editions.service.js';
import type { SellerEditionDto } from './seller-editions.dto.js';
import { linkNewBook } from './title-aliases/title-aliases.js';
import { queueTitleLinks } from './title-links/title-links-queue.js';
import { lockWorks } from './works.js';

/*
 * Which book a shop's copy is (story 04-07, decided by the owner on 05/12/2026: no review of book
 * sheets). The shop types the book — title and author, the rest optional — or taps a book Binah
 * already knows; the copy then joins an existing work and edition, or creates them, public at
 * once. Deterministic, never merging two different books (A1):
 *   1. a valid ISBN Binah knows: that edition; a title or author that differs from its work
 *      (after `binah_normalise`) is 409 `ISBN_OTHER_BOOK` naming that book, nothing written;
 *   2. the suggestion tapped (`fromEditionId`), left unchanged: that edition;
 *   3. the oldest work with the same normalised title and author, or a new one; inside it, an
 *      edition with the same normalised publisher, year and pages (empty equals empty), or a new one.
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

/** The 13 digits of a typed ISBN, null when none was typed, or 400 `ISBN_INVALID` naming `field`. */
function readIsbn(typed: string | null | undefined, field = 'book.isbn'): string | null {
  if (typed === undefined || typed === null) return null;
  const isbn = isbn13Of(typed);
  if (!isbn)
    throw new ApiError(HttpStatus.BAD_REQUEST, 'ISBN_INVALID', 'Cet ISBN n’est pas valide : vérifiez ses chiffres (ISBN-10 ou ISBN-13).', [
      { field, rules: ['isbn'] },
    ]);
  return isbn;
}

/** A free slug for a new work's title (`livre` when the title gives none), never a client value. Unique by the database too (Book_slug_key). */
async function bookSlug(tx: Tx, title: string, except?: string): Promise<string> {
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
  book: { select: { slug: true, title: true, author: true, language: true, rayon: true } },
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
  };
}

/** 409 `ISBN_OTHER_BOOK`: the ISBN is the edition `held`, of another title or author; « C'est ce livre » fills the form with it. */
const isbnOtherBook = (held: SuggestedRow) =>
  new ApiError(HttpStatus.CONFLICT, 'ISBN_OTHER_BOOK', `Cet ISBN est celui de « ${held.book.title} » de ${held.book.author}.`, {
    edition: toSellerEdition(held),
  });

/** The facts a source holds for an ISBN no edition has yet (story 15-07), as the lock reads them. */
type SourceFacts = {
  source: BookFactsSource;
  sourceId: string | null;
  title: string;
  author: string;
  publisher: string | null;
  publishedYear: number | null;
  pages: number | null;
  language: string | null;
};

/** 409 `ISBN_OTHER_BOOK` for an ISBN the source knows under another title or author (story 15-07): no edition yet, the source's facts. */
const isbnOtherBookOfSource = (facts: SourceFacts) =>
  new ApiError(HttpStatus.CONFLICT, 'ISBN_OTHER_BOOK', `Cet ISBN est celui de « ${facts.title} » de ${facts.author}.`, {
    edition: null,
    facts: { title: facts.title, author: facts.author, publisher: facts.publisher, publishedYear: facts.publishedYear, pages: facts.pages, language: facts.language },
  });

/**
 * The lock of one ISBN's facts (story 15-07 review, rounds 1 and 2): `shared` for a publish that
 * reads them and writes the edition, `exclusive` for the owner's correction. A transaction-level
 * advisory lock, so it holds even when no `IsbnFacts` row exists yet (a row lock would lock nothing).
 */
export async function lockIsbnFacts(tx: Tx, isbn: string, mode: 'shared' | 'exclusive'): Promise<void> {
  if (mode === 'shared') await tx.$queryRaw`SELECT pg_advisory_xact_lock_shared(hashtext('isbn-facts:' || ${isbn}))::text`;
  else await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('isbn-facts:' || ${isbn}))::text`;
}

/**
 * Rule 1b (story 15-07): an ISBN no edition holds yet, whose facts a source gave (`IsbnFacts` FOUND,
 * Open Library or the owner's correction). The lock is the server's: the title and author must be
 * the source's (after `binah_normalise`), else 409 `ISBN_OTHER_BOOK`; the source's title and author
 * are written as it gives them, and each other fact it gives replaces what the body says (publisher,
 * year, pages, language). Read only: the lookup ran before the transaction (`IsbnFactsService.prepare`).
 */
async function withSourceFacts(tx: Tx, isbn: string, book: BookFields): Promise<{ book: BookFields; facts: SourceFacts | null }> {
  // Review P2: the ISBN's facts lock, shared, held until the edition is written, so the owner's
  // correction (`IsbnFactsService.correct`, the same lock exclusive) waits for it and then corrects
  // that edition too, never the other way round — with or without a stored row (review round 2, P3).
  await lockIsbnFacts(tx, isbn, 'shared');
  const stored = await tx.isbnFacts.findUnique({ where: { isbn } });
  if (stored?.status !== 'FOUND' || !stored.source || !stored.title || !stored.author) return { book, facts: null };
  const facts: SourceFacts = { ...stored, source: stored.source, title: stored.title, author: stored.author };
  if (
    !(await sameNormalised(tx, [
      [book.title, facts.title],
      [book.author, facts.author],
    ]))
  )
    throw isbnOtherBookOfSource(facts);
  return {
    facts,
    book: {
      ...book,
      title: facts.title,
      author: facts.author,
      publisher: facts.publisher ?? book.publisher,
      publishedYear: facts.publishedYear ?? book.publishedYear,
      pages: facts.pages ?? book.pages,
      language: facts.language ?? book.language,
    },
  };
}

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
async function lockedEdition(tx: Tx, id: string): Promise<SuggestedRow | null> {
  await tx.$queryRaw`SELECT 1 FROM "BookEdition" WHERE "id" = ${id}::uuid FOR KEY SHARE`;
  return tx.bookEdition.findUnique({ where: { id }, select: SUGGESTED_EDITION });
}

/**
 * Rule 1: the edition holding `isbn`, or null. An edit (`leaving`) that
 * corrects the title or author of the copy's own edition, made by a shop and holding no other
 * copy, is not another book: that edition gives its ISBN up (it is deleted once left,
 * `removeIfOrphan`) and the copy moves where rule 3 puts it, the ISBN carried.
 */
async function byIsbn(tx: Tx, isbn: string, book: BookFields, leaving?: LeftCopy): Promise<SuggestedRow | null> {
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
    // Story 15-11: the ISBN given up writes the book's text; the works' keys first, as every write of a "Book".
    await lockWorks(tx, [leaving.bookId], book);
    // Its lookup state goes with the ISBN (CHECK BookEdition_titleLinks_isbn): a new one is looked up afresh (story 15-05).
    await tx.bookEdition.update({ where: { id: held.id }, data: { isbn: null, titleLinksStatus: null, titleLinksCheckedAt: null, titleLinksAttempts: 0 } });
    return null;
  }
  throw isbnOtherBook(held);
}

/** Whether the edition `editionId` was made by a shop and holds no copy but `listingId`. */
async function ownedAlone(tx: Tx, editionId: string, listingId: string): Promise<boolean> {
  const edition = await tx.bookEdition.findUniqueOrThrow({ where: { id: editionId }, select: { proposedByStoreId: true, factsSource: true } });
  // Facts a source or the owner gave (story 15-07) are not the shop's to give up: only a typed edition (review P3).
  return edition.proposedByStoreId !== null && edition.factsSource === 'SELLER' && (await tx.listing.count({ where: { editionId, NOT: { id: listingId } } })) === 0;
}

/** Rule 2: the suggestion `fromEditionId`, when it exists and title, author, publisher, year, ISBN and pages are as it has them. */
async function bySuggestion(tx: Tx, fromEditionId: string, book: BookFields, isbn: string | null): Promise<SuggestedRow | null> {
  const edition = await lockedEdition(tx, fromEditionId);
  return edition && leftUnchanged(edition, book, isbn) ? edition : null;
}

/** Whether what was typed is the suggestion `edition` as it has it. */
function leftUnchanged(edition: SuggestedRow, book: BookFields, isbn: string | null): boolean {
  return (
    edition.book.title === book.title &&
    edition.book.author === book.author &&
    edition.publisher === (book.publisher ?? null) &&
    edition.publishedYear === (book.publishedYear ?? null) &&
    edition.isbn === isbn &&
    edition.pages === (book.pages ?? null)
  );
}

/** The oldest work with the title and author of `book`, normalised: the query of rule 3, `FOR UPDATE` added by the caller that writes. */
const oldestWork = (book: BookFields) => Prisma.sql`
  SELECT "id" FROM "Book"
  WHERE "searchTitle" = public.binah_normalise(${book.title}) AND "searchAuthor" = public.binah_normalise(${book.author})
  ORDER BY "createdAt", "id"
  LIMIT 1`;

/**
 * The book a new copy typed so would join (`resolveBook`, rules 1 to 3), read without a lock or a
 * write; null: a new one, or a publish that would be refused (an ISBN of another book). The studio's
 * « un autre livre » warning (story 15-11): a book that groups with no other (« Collectif ») is
 * answered by its own copies only, and the same title and author may be another book's.
 */
export async function bookJoined(tx: Tx, book: BookFields, fromEditionId: string | null): Promise<string | null> {
  const isbn = book.isbn ? isbn13Of(book.isbn) : null;
  const held = isbn ? await tx.bookEdition.findUnique({ where: { isbn }, select: SUGGESTED_EDITION }) : null;
  if (held) {
    const same = await sameNormalised(tx, [
      [book.title, held.book.title],
      [book.author, held.book.author],
    ]);
    return same ? held.bookId : null;
  }
  const tapped = fromEditionId ? await tx.bookEdition.findUnique({ where: { id: fromEditionId }, select: SUGGESTED_EDITION }) : null;
  if (tapped && leftUnchanged(tapped, book, isbn)) return tapped.bookId;
  const [found] = await tx.$queryRaw<Array<{ id: string }>>(oldestWork(book));
  return found?.id ?? null;
}

/**
 * Rule 3: the oldest work of this normalised title and author, or a new one (public with its
 * first copy). The work found is locked `FOR UPDATE`: an edition added to it
 * locks it so too (trigger `BookEdition_search_text`), and two shops adding editions to one work
 * at once must queue, not each hold a share the other's trigger waits on.
 */
async function workOf(tx: Tx, book: BookFields): Promise<{ id: string; created: boolean }> {
  const [found] = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`${oldestWork(book)} FOR UPDATE`);
  if (found) return { id: found.id, created: false };
  const created = await tx.book.create({
    data: {
      slug: await bookSlug(tx, book.title),
      title: book.title,
      author: book.author,
      language: book.language ?? null,
      rayon: book.rayon ?? null,
    },
    select: { id: true },
  });
  // The catalogue match (story 15-03): another book's title in this language, same author, links both ways.
  await linkNewBook(tx, created.id);
  return { id: created.id, created: true };
}

/**
 * Rule 3 inside the work `bookId`: an edition with the same normalised publisher, the same year
 * and pages (an empty field equals an empty one), and no other ISBN; or a new one, recording the
 * creating shop (`proposedByStoreId`, never shown).
 */
async function editionOf(tx: Tx, storeId: string, bookId: string, book: BookFields, isbn: string | null, facts: SourceFacts | null = null): Promise<string> {
  const publisher = book.publisher ?? null;
  const year = book.publishedYear ?? null;
  const pages = book.pages ?? null;
  const [found] = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "BookEdition"
    WHERE "bookId" = ${bookId}::uuid
      AND public.binah_normalise("publisher") IS NOT DISTINCT FROM public.binah_normalise(${publisher}::text)
      AND "publishedYear" IS NOT DISTINCT FROM ${year}::int
      AND "pages" IS NOT DISTINCT FROM ${pages}::int
      AND (${isbn}::text IS NULL OR "isbn" IS NULL)
    ORDER BY "createdAt", "id"
    LIMIT 1
    FOR KEY SHARE`;
  // Its facts' provenance (story 15-07): read from a source by its ISBN, or typed.
  const provenance = facts && { factsSource: facts.source, factsSourceId: facts.source === 'OPEN_LIBRARY' ? facts.sourceId : null };
  if (found) {
    // An edition without ISBN, matching the source's facts, takes the ISBN (`fillBlanks`) and so the source's provenance (review P3).
    if (provenance && isbn) await tx.bookEdition.updateMany({ where: { id: found.id, isbn: null }, data: provenance });
    return found.id;
  }
  const created = await tx.bookEdition.create({
    data: {
      bookId,
      isbn,
      publisher,
      publishedYear: year,
      pages,
      proposedByStoreId: storeId,
      ...provenance,
    },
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
  let asked = (['language', 'rayon'] as const).filter((field) => book[field] !== undefined && book[field] !== null && book[field] !== work[field]);
  // Review round 2 (P2): a language a source or the owner gave (an edition not typed by a shop) is
  // the source's, as on a create (criterion 7): kept, never the body's. A blank there is still filled.
  if (asked.includes('language') && work.language !== null && (await tx.bookEdition.count({ where: { bookId, NOT: { factsSource: 'SELLER' } } })) > 0)
    asked = asked.filter((field) => field !== 'language');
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
 * one is ignored. Blanks of a joined work or edition are filled
 * with the typed values; nothing set is replaced. A new ISBN created at the same instant by
 * another shop fails on the unique index (P2002): the caller runs its transaction again, which
 * then finds it (rule 1).
 */
export async function resolveBook(tx: Tx, storeId: string, typed: BookFields, fromEditionId?: string, leaving?: LeftCopy): Promise<EditionOfWork> {
  const isbn = readIsbn(typed.isbn);
  const held = isbn ? await byIsbn(tx, isbn, typed, leaving) : null;
  // No edition holds the ISBN: the source's facts, when it gave some, are locked (story 15-07).
  const { book, facts } = isbn && !held ? await withSourceFacts(tx, isbn, typed) : { book: typed, facts: null };
  const known = held || (fromEditionId && (await bySuggestion(tx, fromEditionId, book, isbn))) || null;
  // Story 15-11: the works left, joined and typed, locked together before the first lock or write of a "Book".
  await lockWorks(tx, [known?.bookId, leaving?.bookId], book);
  let bookId: string;
  let editionId: string;
  if (known) {
    bookId = known.bookId;
    editionId = known.id;
  } else {
    const work = await workOf(tx, book);
    bookId = work.id;
    editionId = await editionOf(tx, storeId, bookId, book, isbn, facts);
  }
  if (leaving && bookId === leaving.bookId) await setOwnWork(tx, bookId, leaving.listingId, book);
  await fillBlanks(tx, bookId, editionId, book, isbn);
  // Its titles in other languages looked up later by the job, never in this request (story 15-05).
  await queueTitleLinks(tx, editionId);
  const edition = await tx.bookEdition.findUniqueOrThrow({
    where: { id: editionId },
    select: { id: true, bookId: true, book: { select: { slug: true, title: true } } },
  });
  return toEditionOfWork(edition);
}

/**
 * Before a copy may leave the edition `editionId` (an edit of its book, story 04-07): that edition
 * locked `FOR UPDATE`, before the copy (the edition, then its copies: the one order every write
 * takes), so the edit's cleanup (`removeIfOrphan`) already holds it when it counts the copies left.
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
    await tx.bookEdition.delete({ where: { id: editionId } });
  }
  await tx.$queryRaw`SELECT 1 FROM "Book" WHERE "id" = ${bookId}::uuid FOR UPDATE`;
  // A work goes only when none of its editions is the catalogue's own and no copy names it (its shop-made editions, empty, go with it).
  const catalogueEditions = await tx.bookEdition.count({ where: { bookId, proposedByStoreId: null } });
  if (catalogueEditions === 0 && (await tx.listing.count({ where: { bookId } })) === 0) await tx.book.deleteMany({ where: { id: bookId } });
}
