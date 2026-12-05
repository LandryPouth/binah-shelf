import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { freeSlug, slugify } from '../common/slug.js';
import { Prisma } from '../generated/prisma/client.js';
import type { EditionPatchDto, ProposedEditionDto, ProposedWorkDto } from './edition-proposal.dto.js';
import { isbn13Of } from './isbn.js';
import { toEditionOfWork, type EditionOfWork } from './seller-editions.service.js';
import type { SellerEditionDto } from './seller-editions.dto.js';
import { similarReferences } from './similar-references.js';

/*
 * A seller proposes a book missing from the catalogue (story 04-04, decided by the human on
 * 02/12/2026), and corrects it while it waits. Every function works inside the caller's
 * transaction (`tx`), so `listings` writes the seller's copy in the same one: a proposal never
 * exists without the copy it was made for, nor a copy without its reference. The shop is the
 * caller's own approved one, read by `listings` from `shops/public`; nothing here trusts a shop
 * the request names. Only `catalog` writes Book and BookEdition.
 */

type Tx = Prisma.TransactionClient;

/** What a seller proposes: a new work with its edition, or « une autre édition » of an approved work. */
export type EditionProposal = {
  /** « Une autre édition de ce livre »: an approved work (`SellerEditionDto.workId`). */
  workId?: string;
  /** « Un nouveau livre ». Exactly one of `workId` and `work`. */
  work?: ProposedWorkDto;
  edition: ProposedEditionDto;
  /** « Ce n'est pas celui-ci »: the seller saw the similar references and goes on. */
  notADuplicate: boolean;
};

/**
 * Where the seller's copy goes:
 * - `proposed`: the new pending reference, which the seller may see (`edition`);
 * - `isbnUnderReview`: the ISBN is already another shop's pending edition (decided by the human
 *   on 02/12/2026): the copy goes to it and waits, and nothing of it may leave the API (neither
 *   its shop nor its title, author or other fields), only that this ISBN is under review.
 */
export type ProposedEdition =
  | { kind: 'proposed'; target: EditionOfWork; edition: SellerEditionDto }
  | { kind: 'isbnUnderReview'; target: EditionOfWork };

const EDITION_COLUMNS = {
  id: true,
  bookId: true,
  isbn: true,
  publisher: true,
  publishedYear: true,
  format: true,
  pages: true,
  status: true,
  proposedByStoreId: true,
  book: { select: { slug: true, title: true, author: true, status: true } },
} as const;

type EditionRow = Prisma.BookEditionGetPayload<{ select: typeof EDITION_COLUMNS }>;

function toSellerEdition(row: EditionRow): SellerEditionDto {
  return {
    id: row.id,
    workId: row.bookId,
    title: row.book.title,
    author: row.book.author,
    publisher: row.publisher,
    format: row.format,
    publishedYear: row.publishedYear,
    isbn: row.isbn,
    status: row.status === 'APPROVED' && row.book.status === 'APPROVED' ? 'APPROVED' : 'PENDING_REVIEW',
  };
}

const refused = (status: string, bookStatus: string) => status === 'REFUSED' || bookStatus === 'REFUSED';
const visibleTo = (row: EditionRow, storeId: string) =>
  (row.status === 'APPROVED' && row.book.status === 'APPROVED') || (row.status === 'PENDING_REVIEW' && row.proposedByStoreId === storeId);

/** The 13 digits of a typed ISBN, null when none was typed, or 400 `ISBN_INVALID`. */
function readIsbn(typed: string | null | undefined): string | null {
  if (typed === undefined || typed === null) return null;
  const isbn = isbn13Of(typed);
  if (!isbn)
    throw new ApiError(HttpStatus.BAD_REQUEST, 'ISBN_INVALID', 'Cet ISBN n’est pas valide : vérifiez ses chiffres (ISBN-10 ou ISBN-13).', [
      { field: 'edition.isbn', rules: ['isbn'] },
    ]);
  return isbn;
}

/**
 * The edition already holding `isbn`, as the rules decided on 02/12/2026 say:
 * - one the seller may see (approved, or their own pending one): 409 `ISBN_EXISTS` naming it, and
 *   the form switches to it;
 * - a refused one: 409 `ISBN_REFUSED` (Binah Shelf already turned this reference down);
 * - another shop's pending one: it, so the copy attaches to it (`isbnUnderReview`).
 * Null when no edition has it. `except` is the edition being corrected.
 */
async function editionHoldingIsbn(tx: Tx, isbn: string, storeId: string, except?: string): Promise<EditionRow | null> {
  // Locked (FOR SHARE) before it is read: a copy attached to it is written against the edition as
  // read here, never one its proposer is correcting at the same instant (that takes FOR UPDATE).
  await tx.$queryRaw`SELECT 1 FROM "BookEdition" WHERE "isbn" = ${isbn} FOR SHARE`;
  const held = await tx.bookEdition.findUnique({ where: { isbn }, select: EDITION_COLUMNS });
  if (!held || held.id === except) return null;
  if (refused(held.status, held.book.status))
    throw new ApiError(HttpStatus.CONFLICT, 'ISBN_REFUSED', 'Cet ISBN correspond à une fiche refusée par Binah Shelf.');
  if (visibleTo(held, storeId))
    throw new ApiError(HttpStatus.CONFLICT, 'ISBN_EXISTS', 'Ce livre est déjà dans le catalogue : sa fiche a été choisie.', {
      edition: toSellerEdition(held),
    });
  return held;
}

/** A free slug for a new work's title (`livre` when the title gives none). Unique by the database too (Book_slug_key). */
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

/** New references a shop may propose in PROPOSAL_WINDOW_MS (review 04-04: the desk is people). */
export const PROPOSALS_PER_DAY = 20;
const PROPOSAL_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * 429 `PROPOSAL_LIMIT` once the shop `storeId` proposed PROPOSALS_PER_DAY references in the last
 * 24 hours (whatever became of them). The shop's proposals are serialised by a transaction-scoped
 * advisory lock, so two at once cannot both pass the count.
 */
async function withinDailyLimit(tx: Tx, storeId: string, now: Date): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(${`edition-proposals:${storeId}`}, 0))) l`;
  const recent = await tx.bookEdition.count({
    where: { proposedByStoreId: storeId, submittedAt: { gte: new Date(now.getTime() - PROPOSAL_WINDOW_MS) } },
  });
  if (recent >= PROPOSALS_PER_DAY)
    throw new ApiError(
      HttpStatus.TOO_MANY_REQUESTS,
      'PROPOSAL_LIMIT',
      `Votre boutique a atteint sa limite de ${PROPOSALS_PER_DAY} fiches proposées en 24 h : réessayez demain, ou choisissez un livre du catalogue.`,
    );
}

/** 409 SIMILAR_EXISTS with the suggestions a seller may see. */
const similarExists = (shown: SellerEditionDto[]) =>
  new ApiError(HttpStatus.CONFLICT, 'SIMILAR_EXISTS', 'Ce livre est peut-être déjà dans le catalogue : choisissez-le, ou confirmez que ce n’est pas celui-ci.', {
    suggestions: shown,
  });

/** The edition's columns from a proposal (the ISBN already read). */
function editionData(edition: ProposedEditionDto, isbn: string | null) {
  return {
    isbn,
    publisher: edition.publisher ?? null,
    publishedYear: edition.publishedYear ?? null,
    format: edition.format ?? null,
    pages: edition.pages ?? null,
  };
}

/**
 * The seller of `storeId` proposes a reference (story 04-04), inside `tx`. In this order, before
 * any write: the ISBN (checksum, then the edition holding it), then for a new work the similar
 * references (409 `SIMILAR_EXISTS` with up to 5 the seller may see, unless `notADuplicate`).
 * The proposal is written PENDING_REVIEW, with the closest reference and its score for the desk,
 * within PROPOSALS_PER_DAY a shop (attaching a copy to an ISBN under review creates none).
 * A concurrent proposal of the same ISBN or slug fails on the unique index (P2002): the caller
 * runs the transaction again, which then finds it.
 */
export async function proposeEdition(tx: Tx, storeId: string, proposal: EditionProposal): Promise<ProposedEdition> {
  if ((proposal.workId === undefined) === (proposal.work === undefined))
    throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Certaines informations envoyées sont invalides.', [
      { field: 'work', rules: ['exactlyOneOfWorkOrWorkId'] },
    ]);
  const isbn = readIsbn(proposal.edition.isbn);
  if (isbn) {
    const held = await editionHoldingIsbn(tx, isbn, storeId);
    if (held) return { kind: 'isbnUnderReview', target: toEditionOfWork(held) };
  }
  const now = new Date();
  await withinDailyLimit(tx, storeId, now);
  const pending = { status: 'PENDING_REVIEW' as const, proposedByStoreId: storeId, submittedAt: now };

  let created: EditionRow;
  if (proposal.workId !== undefined) {
    const work = await tx.book.findFirst({ where: { id: proposal.workId, status: 'APPROVED' }, select: { id: true } });
    if (!work) throw new ApiError(HttpStatus.NOT_FOUND, 'WORK_NOT_FOUND', 'Ce livre est introuvable dans le catalogue.');
    created = await tx.bookEdition.create({
      data: { bookId: work.id, ...editionData(proposal.edition, isbn), ...pending },
      select: EDITION_COLUMNS,
    });
  } else {
    const work = proposal.work!;
    const similar = await similarReferences(tx, work.title, work.author, storeId);
    if (similar.shown.length > 0 && !proposal.notADuplicate) throw similarExists(similar.shown);
    const book = await tx.book.create({
      data: {
        slug: await bookSlug(tx, work.title),
        title: work.title,
        author: work.author,
        language: work.language,
        rayon: work.rayon,
        summary: work.summary ?? null,
        status: 'PENDING_REVIEW',
      },
      select: { id: true },
    });
    created = await tx.bookEdition.create({
      data: {
        bookId: book.id,
        ...editionData(proposal.edition, isbn),
        ...pending,
        duplicateOfEditionId: similar.best?.editionId ?? null,
        duplicateScore: similar.best?.score ?? null,
      },
      select: EDITION_COLUMNS,
    });
  }
  return { kind: 'proposed', target: toEditionOfWork(created), edition: toSellerEdition(created) };
}

/** The work's fields of a patch: only while the work itself waits (a new book). */
const WORK_FIELDS = ['title', 'author', 'language', 'rayon', 'summary'] as const;

/**
 * Whether another shop than the proposer has a copy of the edition, read by `listings` (the owner
 * of Listing) inside the same transaction, after the edition is locked.
 */
export type SharedWithOtherShops = (tx: Tx, editionId: string, proposerId: string) => Promise<boolean>;

/**
 * The shop `storeId` corrects its pending reference `editionId` (story 04-04, decided by the
 * human on 02/12/2026: only the proposing shop, only while PENDING_REVIEW; once approved only an
 * admin, story 04-05; a refused one nobody). The edition is locked (`FOR UPDATE`) so a decision
 * of the desk and a correction never cross: whichever comes second sees the other's result.
 * 404 `EDITION_NOT_FOUND`, 403 `NOT_YOUR_REFERENCE`, 409 `NOT_PENDING`; the ISBN as on a proposal.
 * Once another shop has a copy of it (an ISBN under review attached it), what names the book —
 * ISBN, title, author, format — no longer changes: 409 `REFERENCE_SHARED` (decided by the
 * coordinator, review 04-04); the rest stays the proposer's to correct. A new title or author is
 * compared with the catalogue again, as on a proposal (409 `SIMILAR_EXISTS` unless
 * `notADuplicate`), and the closest reference and its score are kept for the desk.
 */
export async function patchPendingEdition(
  tx: Tx,
  storeId: string,
  editionId: string,
  patch: EditionPatchDto,
  sharedWithOtherShops: SharedWithOtherShops,
): Promise<SellerEditionDto> {
  await tx.$queryRaw`SELECT 1 FROM "BookEdition" WHERE "id" = ${editionId}::uuid FOR UPDATE`;
  const edition = await tx.bookEdition.findUnique({ where: { id: editionId }, select: EDITION_COLUMNS });
  if (!edition) throw new ApiError(HttpStatus.NOT_FOUND, 'EDITION_NOT_FOUND', 'Ce livre est introuvable dans le catalogue.');
  if (edition.proposedByStoreId !== storeId)
    throw new ApiError(HttpStatus.FORBIDDEN, 'NOT_YOUR_REFERENCE', 'Seule la boutique qui a proposé cette fiche peut la corriger.');
  const notPending = () =>
    new ApiError(HttpStatus.CONFLICT, 'NOT_PENDING', 'Cette fiche a déjà été vérifiée par Binah Shelf : elle ne se corrige plus ici.');
  if (edition.status !== 'PENDING_REVIEW') throw notPending();
  const touchesWork = WORK_FIELDS.some((field) => patch[field] !== undefined);
  if (touchesWork && edition.book.status !== 'PENDING_REVIEW') throw notPending();

  const isbn = patch.isbn === undefined ? undefined : readIsbn(patch.isbn);
  const title = patch.title !== undefined && patch.title !== edition.book.title ? patch.title : undefined;
  const author = patch.author !== undefined && patch.author !== edition.book.author ? patch.author : undefined;
  const renames = (isbn !== undefined && isbn !== edition.isbn) || title !== undefined || author !== undefined || (patch.format !== undefined && patch.format !== edition.format);
  if (renames && (await sharedWithOtherShops(tx, edition.id, storeId)))
    throw new ApiError(
      HttpStatus.CONFLICT,
      'REFERENCE_SHARED',
      'Une autre boutique a rattaché un exemplaire à cette fiche : son ISBN, son titre, son auteur et son format ne se changent plus. Binah Shelf les vérifiera.',
    );
  if (isbn && (await editionHoldingIsbn(tx, isbn, storeId, edition.id)))
    // Another shop's pending edition: one reference per ISBN; nothing of it is revealed.
    throw new ApiError(HttpStatus.CONFLICT, 'ISBN_UNDER_REVIEW', 'Cet ISBN est déjà en cours de vérification par Binah Shelf.');

  let duplicate: { duplicateOfEditionId: string | null; duplicateScore: number | null } | undefined;
  if (title !== undefined || author !== undefined) {
    const similar = await similarReferences(tx, title ?? edition.book.title, author ?? edition.book.author, storeId, edition.bookId);
    if (similar.shown.length > 0 && !patch.notADuplicate) throw similarExists(similar.shown);
    duplicate = { duplicateOfEditionId: similar.best?.editionId ?? null, duplicateScore: similar.best?.score ?? null };
  }

  if (touchesWork) {
    await tx.book.update({
      where: { id: edition.bookId },
      data: {
        ...(title !== undefined && { title, slug: await bookSlug(tx, title, edition.bookId) }),
        ...(author !== undefined && { author }),
        ...(patch.language !== undefined && { language: patch.language }),
        ...(patch.rayon !== undefined && { rayon: patch.rayon }),
        ...(patch.summary !== undefined && { summary: patch.summary }),
      },
    });
  }
  const updated = await tx.bookEdition.update({
    where: { id: edition.id },
    data: {
      ...(isbn !== undefined && { isbn }),
      ...(patch.publisher !== undefined && { publisher: patch.publisher }),
      ...(patch.publishedYear !== undefined && { publishedYear: patch.publishedYear }),
      ...(patch.format !== undefined && { format: patch.format }),
      ...(patch.pages !== undefined && { pages: patch.pages }),
      ...duplicate,
    },
    select: EDITION_COLUMNS,
  });
  return toSellerEdition(updated);
}
