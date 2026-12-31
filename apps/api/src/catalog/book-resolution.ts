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
import { booksOfWork, isTitle, lockWorks } from './works.js';

/*
 * Which book a shop's copy is (story 04-07, decided by the owner on 05/12/2026: no review of book
 * sheets). The shop types the book — title and author, the rest optional — or taps a book Binah
 * already knows; the copy then joins an existing work and edition, or creates them, public at
 * once. Deterministic, never merging two different books (A1):
 *   1. a valid ISBN Binah knows: that edition; a title or author that differs from its work
 *      (after `binah_normalise`) is 409 `ISBN_OTHER_BOOK` naming that book, nothing written — unless
 *      they are the source's own for that ISBN, another spelling of the same work (story 15-13);
 *   2. the suggestion tapped (`fromEditionId`), left unchanged (its language included): that edition;
 *   3. a printing (`Book`) of the typed title and author, compared as printings are grouped (story
 *      15-11; an author that names nobody: the exact normalised title and author), then of the
 *      language (story 15-13, `choosePrinting`), or a new one; inside it, an edition with the same
 *      normalised publisher, year and pages (empty equals empty), or a new one.
 *
 *      | typed       | the printings of that title and author | the copy joins                      |
 *      | a language  | one in it                              | the oldest in it                    |
 *      | a language  | none in it, one with no language       | that one, which takes the language  |
 *      | a language  | only other languages                   | a new one                           |
 *      | no language | one                                    | that one                            |
 *      | no language | several                                | the oldest with none, made if need  |
 *
 *      An edit keeps the copy on its own printing when the language is left out or unchanged; a
 *      printing a shop typed that holds no other copy takes a new language itself.
 * Joining shared rows, a shop only fills what is empty there (language, rayon; publisher, year,
 * pages, ISBN), never replaces a value: nobody reviews, so no shop changes what another shop's
 * buyers read. A source's facts do, on a printing only shops typed: its title and author are written
 * (story 15-13, the same compared work).
 * Every function runs inside the caller's transaction (`listings` writes the copy in the same one).
 * Only `catalog` writes Book and BookEdition.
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

/** An edition holding an ISBN, with who gave its facts. */
const HELD_EDITION = { ...SUGGESTED_EDITION, factsSource: true } satisfies Prisma.BookEditionSelect;

/**
 * Whether the title and author typed name the edition `held` of `isbn`: its printing's (after
 * `binah_normalise`), or, for an edition whose facts a source or the owner gave, the facts stored for
 * the ISBN when they are the same work (story 15-13 review P2-1: a printing keeps the text of the
 * first source, and another may spell it otherwise).
 */
async function namesHeld(tx: Tx, held: Prisma.BookEditionGetPayload<{ select: typeof HELD_EDITION }>, isbn: string, book: BookFields): Promise<boolean> {
  const typed = (title: string, author: string) =>
    sameNormalised(tx, [
      [book.title, title],
      [book.author, author],
    ]);
  if (await typed(held.book.title, held.book.author)) return true;
  if (held.factsSource === 'SELLER') return false;
  const stored = await tx.isbnFacts.findUnique({ where: { isbn } });
  return stored?.status === 'FOUND' && !!stored.title && !!stored.author && (await typed(stored.title, stored.author)) && (await isTitle(tx, held.bookId, book.title, book.author));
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
  const held = await tx.bookEdition.findUniqueOrThrow({ where: { id: row.id }, select: HELD_EDITION });
  if (await namesHeld(tx, held, isbn, book)) return held;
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

/** Whether what was typed is the suggestion `edition` as it has it; a language typed is part of it (story 15-13), one left out is not. */
function leftUnchanged(edition: SuggestedRow, book: BookFields, isbn: string | null): boolean {
  return (
    edition.book.title === book.title &&
    edition.book.author === book.author &&
    (!book.language || edition.book.language === book.language) &&
    edition.publisher === (book.publisher ?? null) &&
    edition.publishedYear === (book.publishedYear ?? null) &&
    edition.isbn === isbn &&
    edition.pages === (book.pages ?? null)
  );
}

/** A printing of the typed title and author, as the choice reads it. */
type Candidate = { id: string; language: string | null };

/**
 * The condition on "Book" (unqualified columns) a printing of this title and author meets, one place
 * for resolution and « Corriger »: its work's key (story 15-11: « Newport, Cal » is « Cal Newport »),
 * or, when the author names nobody and there is no key, the exact normalised title and author (a
 * second « Mathématiques » by « Collectif » joins the first). `grouped`: a new printing of them would
 * join their work.
 */
export async function printingsOfText(tx: Tx, title: string, author: string): Promise<{ where: Prisma.Sql; grouped: boolean }> {
  const [named] = await tx.$queryRaw<Array<{ key: string | null }>>`SELECT public.binah_work_key(${title}, ${author}) AS "key"`;
  const key = named?.key ?? null;
  const where = key ? Prisma.sql`"workKey" = ${key}` : Prisma.sql`"searchTitle" = public.binah_normalise(${title}) AND "searchAuthor" = public.binah_normalise(${author})`;
  return { where, grouped: key !== null };
}

/** The printings the title and author of `book` name (`printingsOfText`), the oldest first. */
async function printingsNamed(tx: Tx, book: BookFields): Promise<{ candidates: Candidate[]; grouped: boolean }> {
  const { where: same, grouped } = await printingsOfText(tx, book.title, book.author);
  const candidates = await tx.$queryRaw<Candidate[]>(Prisma.sql`SELECT "id", "language" FROM "Book" WHERE ${same} ORDER BY "createdAt", "id"`);
  return { candidates, grouped };
}

/**
 * The works' locks of a publish or an edit (`lockWorks`: `bookIds` and the typed text), and, for a
 * printing with no key, its own: it is locked by its id (as « Corriger » locks it), not by the typed
 * text (story 15-13 review P3-1). Those the text names are locked and read again until none is new;
 * `printingOf` then reads them under these locks.
 */
async function lockNamedWorks(tx: Tx, bookIds: ReadonlyArray<string | null | undefined>, book: BookFields): Promise<void> {
  const keyless = async () => {
    const { candidates, grouped } = await printingsNamed(tx, book);
    return grouped ? [] : candidates.map((c) => c.id);
  };
  const locked = new Set<string>();
  let more = await keyless();
  do {
    await lockWorks(tx, [...bookIds, ...more], book);
    for (const id of more) locked.add(id);
    more = (await keyless()).filter((id) => !locked.has(id));
  } while (more.length);
}

/** The printing of the copy an edit moves, and whether it may take another language itself (`mayRelabel`). */
type OwnPrinting = { id: string; relabel: boolean };

/**
 * The printing a copy joins among `candidates` (the oldest first) for the `language` typed (story
 * 15-13, the table above); null: a new one. `own`: the printing of the copy an edit moves, kept when
 * no language is typed or it has that one, relabelled when a shop typed it and it holds no other copy.
 * No language typed and several printings: never a guess between them.
 */
function choosePrinting(candidates: Candidate[], language: string | null, own: OwnPrinting | null): string | null {
  const mine = own && candidates.find((c) => c.id === own.id);
  const unsaid = () => candidates.find((c) => c.language === null)?.id ?? null;
  if (mine && (language === null || mine.language === language)) return mine.id;
  if (language === null) return candidates.length === 1 ? candidates[0]!.id : unsaid();
  const spoken = candidates.find((c) => c.language === language);
  if (spoken) return spoken.id;
  if (mine && (own.relabel || mine.language === null)) return mine.id;
  return unsaid();
}

/**
 * Whether the printing `bookId` may take another language itself: a shop made it (no edition of the
 * catalogue's), no copy but `listingId` is on it, and its language is not one a source or the owner
 * gave (story 15-07: theirs is kept, the copy then joins a printing of the language typed).
 */
async function mayRelabel(tx: Tx, bookId: string, listingId: string): Promise<boolean> {
  if ((await tx.bookEdition.count({ where: { bookId, proposedByStoreId: null } })) > 0) return false;
  if ((await tx.listing.count({ where: { bookId, NOT: { id: listingId } } })) > 0) return false;
  const { language } = await tx.book.findUniqueOrThrow({ where: { id: bookId }, select: { language: true } });
  return language === null || (await tx.bookEdition.count({ where: { bookId, NOT: { factsSource: 'SELLER' } } })) === 0;
}

/**
 * The book a new copy typed so would join (`resolveBook`, rules 1 to 3), read without a lock or a
 * write; `bookId` null: a new printing, `grouped` when it would be one of the typed work (also
 * answered so when the publish would be refused, an ISBN of another book). The studio's « un autre
 * livre » warning (story 15-11): a book that groups with no other (« Collectif ») is answered by its
 * own copies only.
 */
export async function bookJoined(tx: Tx, book: BookFields, fromEditionId: string | null): Promise<{ bookId: string } | { bookId: null; grouped: boolean }> {
  const isbn = book.isbn ? isbn13Of(book.isbn) : null;
  const held = isbn ? await tx.bookEdition.findUnique({ where: { isbn }, select: HELD_EDITION }) : null;
  if (isbn && held) return (await namesHeld(tx, held, isbn, book)) ? { bookId: held.bookId } : { bookId: null, grouped: true };
  const tapped = fromEditionId ? await tx.bookEdition.findUnique({ where: { id: fromEditionId }, select: SUGGESTED_EDITION }) : null;
  if (tapped && leftUnchanged(tapped, book, isbn)) return { bookId: tapped.bookId };
  const { candidates, grouped } = await printingsNamed(tx, book);
  const bookId = choosePrinting(candidates, book.language ?? null, null);
  return bookId ? { bookId } : { bookId: null, grouped };
}

/**
 * Rule 3: the printing of this title, author and language (`choosePrinting`), or a new one (public
 * with its first copy). The works' locks are held (`lockWorks`), so the printings read here cannot
 * change under the choice. The one chosen is locked `FOR UPDATE`: an edition added to it locks it so
 * too (trigger `BookEdition_search_text`), and two shops adding editions to one printing at once must
 * queue, not each hold a share the other's trigger waits on.
 * The candidates are the printings of the typed title (`workKey`), never of the whole work
 * (`workId`): a work may hold two titles (story 15-12), and a copy never takes the other one.
 */
async function printingOf(tx: Tx, book: BookFields, leaving?: LeftCopy): Promise<{ id: string; created: boolean }> {
  const { candidates } = await printingsNamed(tx, book);
  const language = book.language ?? null;
  const own =
    leaving && candidates.some((c) => c.id === leaving.bookId)
      ? { id: leaving.bookId, relabel: language !== null && (await mayRelabel(tx, leaving.bookId, leaving.listingId)) }
      : null;
  const chosen = choosePrinting(candidates, language, own);
  if (chosen) {
    await tx.$queryRaw`SELECT 1 FROM "Book" WHERE "id" = ${chosen}::uuid FOR UPDATE`;
    return { id: chosen, created: false };
  }
  const created = await tx.book.create({
    data: {
      slug: await bookSlug(tx, book.title),
      title: book.title,
      author: book.author,
      language,
      rayon: book.rayon ?? null,
    },
    select: { id: true },
  });
  // The catalogue match (story 15-03): another book's title in this language, same author, links both ways.
  await linkNewBook(tx, created.id);
  return { id: created.id, created: true };
}

/**
 * A source's title and author on a printing only shops typed (story 15-13 review P2-1: « Newport,
 * Cal » takes « Cal Newport »), else the same facts sent again would be another book's (rule 1). The
 * same compared work (`printingOf` chose it by that), so nothing regroups. A source's or the owner's
 * text is kept: read before `editionOf` gives an edition the source's provenance.
 */
async function writeSourceText(tx: Tx, bookId: string, { title, author }: SourceFacts): Promise<void> {
  if ((await tx.bookEdition.count({ where: { bookId, NOT: { factsSource: 'SELLER' } } })) > 0) return;
  await tx.book.updateMany({ where: { id: bookId, OR: [{ title: { not: title } }, { author: { not: author } }] }, data: { title, author } });
}

/**
 * Rule 3 inside the printing `bookId`: an edition with the same normalised publisher, the same year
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
 * An edit of a copy staying on its printing `bookId`: the language and rayon typed. A printing a
 * shop made, holding no other copy, takes them; one shared with other copies (or the catalogue's
 * own) keeps what it has, and a different value asked is 409 `BOOK_SHARED` naming the field, never
 * silently ignored. A blank asked, or a blank there, is the fill-only rule (`fillBlanks`). Since story
 * 15-13 another language moves the copy instead (`choosePrinting`): the 409 on the language is reached
 * only through an ISBN. The author typed otherwise (« Newport, Cal » for « Cal Newport », one work
 * either way) is written only by the printing's one holder, over facts a shop typed.
 */
async function setOwnWork(tx: Tx, bookId: string, listingId: string, book: BookFields): Promise<void> {
  // The lock `printingOf` takes: a shop joining this printing at the same instant queues behind the count (review 04-07 round 2, P3-C).
  await tx.$queryRaw`SELECT 1 FROM "Book" WHERE "id" = ${bookId}::uuid FOR UPDATE`;
  const work = await tx.book.findUniqueOrThrow({ where: { id: bookId }, select: { author: true, language: true, rayon: true } });
  let asked = (['language', 'rayon'] as const).filter((field) => book[field] !== undefined && book[field] !== null && book[field] !== work[field]);
  // Review round 2 (P2): a language a source or the owner gave (an edition not typed by a shop) is
  // the source's, as on a create (criterion 7): kept, never the body's. A blank there is still filled.
  if (asked.includes('language') && work.language !== null && (await tx.bookEdition.count({ where: { bookId, NOT: { factsSource: 'SELLER' } } })) > 0)
    asked = asked.filter((field) => field !== 'language');
  const respelt = !(await sameNormalised(tx, [[book.author, work.author]]));
  if (!asked.length && !respelt) return;
  const catalogueEditions = await tx.bookEdition.count({ where: { bookId, proposedByStoreId: null } });
  const others = await tx.listing.count({ where: { bookId, NOT: { id: listingId } } });
  if (catalogueEditions === 0 && others === 0) {
    const typedOnly = respelt && (await tx.bookEdition.count({ where: { bookId, NOT: { factsSource: 'SELLER' } } })) === 0;
    await tx.book.update({ where: { id: bookId }, data: { ...Object.fromEntries(asked.map((field) => [field, book[field]])), ...(typedOnly && { author: book.author }) } });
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
  // The suggestion's edition first (the one lock order), its printing read again once the works are locked.
  const tapped = !held && fromEditionId ? await lockedEdition(tx, fromEditionId) : null;
  // Story 15-11: the works left, joined and typed, locked together before the first lock or write of a "Book".
  await lockNamedWorks(tx, [held?.bookId ?? tapped?.bookId, leaving?.bookId], book);
  // Story 15-13: its printing's only copy may have taken another language while the locks were waited for.
  const known = held ?? (tapped ? await bySuggestion(tx, tapped.id, book, isbn) : null);
  let bookId: string;
  let editionId: string;
  if (known) {
    bookId = known.bookId;
    editionId = known.id;
  } else {
    const printing = await printingOf(tx, book, leaving);
    bookId = printing.id;
    if (facts && !printing.created) await writeSourceText(tx, bookId, facts);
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
 * After a copy left the edition `editionId` (story 04-07, an edit of its book, or a deletion): that
 * edition is deleted when a shop created it and no copy is left on it. Then the printings (story
 * 15-13): those a shop made stay while any printing of the work of `bookId` holds a copy (on sale or
 * not) or is the catalogue's (its address shows the whole work); with none, they all go. The
 * catalogue's own references (no creating shop) always stay. The caller holds the work's lock
 * (`lockWorks`), so no copy joins a printing of it between the count and the deletion.
 */
export async function removeIfOrphan(tx: Tx, editionId: string, bookId: string): Promise<void> {
  const [edition] = await tx.$queryRaw<Array<{ proposedByStoreId: string | null }>>`
    SELECT "proposedByStoreId" FROM "BookEdition" WHERE "id" = ${editionId}::uuid FOR UPDATE`;
  if (edition?.proposedByStoreId && (await tx.listing.count({ where: { editionId } })) === 0) {
    await tx.bookEdition.delete({ where: { id: editionId } });
  }
  await tx.$queryRaw`SELECT 1 FROM "Book" WHERE "id" = ${bookId}::uuid FOR UPDATE`;
  const printings = (await tx.$queryRaw<Array<{ id: string }>>(booksOfWork(bookId))).map((p) => p.id);
  const catalogueEditions = await tx.bookEdition.count({ where: { bookId: { in: printings }, proposedByStoreId: null } });
  // The shop-made editions of the printings go with them.
  if (catalogueEditions === 0 && (await tx.listing.count({ where: { bookId: { in: printings } } })) === 0) await tx.book.deleteMany({ where: { id: { in: printings } } });
}
