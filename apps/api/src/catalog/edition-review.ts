import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import type { Prisma, ReferenceStatus } from '../generated/prisma/client.js';
import { bookSlug, readIsbn } from './edition-proposals.js';
import type { EditionPatchDto } from './edition-proposal.dto.js';
import { SIMILAR_MIN_SCORE } from './similar-references.js';

/*
 * The desk's decisions on a proposed reference (story 04-05, decided by the human on 02/12/2026):
 * approve, correct then approve, merge into an approved reference, refuse. Each function works
 * inside the caller's transaction (`tx`): the admin service holds it, moves the copies through
 * `listings/public` and journals the decision in the same one. Only `catalog` writes Book and
 * BookEdition. The edition is locked first (`FOR UPDATE`, as a seller's correction does in
 * 04-04), so two decisions, or a decision and a correction, never cross.
 */

type Tx = Prisma.TransactionClient;

const REVIEW_COLUMNS = {
  id: true,
  bookId: true,
  status: true,
  isbn: true,
  publisher: true,
  publishedYear: true,
  format: true,
  pages: true,
  proposedByStoreId: true,
  book: { select: { status: true, title: true, author: true, language: true, rayon: true, summary: true } },
} as const;

/** A proposed edition as a decision reads it, locked. */
export type ReviewedEdition = Prisma.BookEditionGetPayload<{ select: typeof REVIEW_COLUMNS }> & { proposedByStoreId: string };

export const referenceNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'REFERENCE_NOT_FOUND', 'Cette fiche livre est introuvable.');
export const referenceNotPending = () => new ApiError(HttpStatus.CONFLICT, 'NOT_PENDING', 'Cette fiche n’attend plus de vérification.');

/**
 * The edition `editionId`, locked `FOR UPDATE`, when it waits for the desk: 404
 * `REFERENCE_NOT_FOUND` when no edition has this id, 409 `NOT_PENDING` once decided (approved,
 * refused) or when it is the catalogue's own.
 */
export async function lockPendingEdition(tx: Tx, editionId: string): Promise<ReviewedEdition> {
  await tx.$queryRaw`SELECT 1 FROM "BookEdition" WHERE "id" = ${editionId}::uuid FOR UPDATE`;
  const row = await tx.bookEdition.findUnique({ where: { id: editionId }, select: REVIEW_COLUMNS });
  if (!row) throw referenceNotFound();
  if (row.status !== 'PENDING_REVIEW' || row.proposedByStoreId === null) throw referenceNotPending();
  return row as ReviewedEdition;
}

/**
 * The works `workIds` locked `FOR UPDATE`, in id order (review 04-05, P2-2): the
 * BookEdition_search_text trigger locks the works an edition leaves or joins `FOR UPDATE`, so a
 * decision takes those locks first, the strongest at once, never upgrading a weaker one while
 * another decision waits on it. Called right after `lockPendingEdition`.
 */
export async function lockWorks(tx: Tx, workIds: string[]): Promise<void> {
  const ids = [...new Set(workIds)].sort();
  await tx.$queryRaw`SELECT 1 FROM "Book" WHERE "id" = ANY(${ids}::uuid[]) ORDER BY "id" FOR UPDATE`;
}

/** Who decided and when, written on the edition. */
const reviewed = (adminId: string, note: string | null = null) => ({ reviewedAt: new Date(), reviewedById: adminId, reviewNote: note });

/** A decision clears the likely duplicate 04-04 noted: « Garder séparée » dismissed it, any other decision settled it (P3-7). */
const NO_DUPLICATE = { duplicateOfEditionId: null, duplicateScore: null };

/** The statuses before and after, as the journal keeps them. */
export type StatusChange = { status: ReferenceStatus; workStatus: ReferenceStatus };

/**
 * « Valider »: the edition APPROVED, and its work when it waited too (a new book). Its waiting
 * copies become public by themselves (the readers' seam, 04-04): no copy is written.
 */
export async function approveEdition(tx: Tx, edition: ReviewedEdition, adminId: string): Promise<{ before: StatusChange; after: StatusChange }> {
  await tx.bookEdition.update({ where: { id: edition.id }, data: { status: 'APPROVED', ...NO_DUPLICATE, ...reviewed(adminId) } });
  if (edition.book.status === 'PENDING_REVIEW') await tx.book.update({ where: { id: edition.bookId }, data: { status: 'APPROVED' } });
  return {
    before: { status: 'PENDING_REVIEW', workStatus: edition.book.status },
    after: { status: 'APPROVED', workStatus: edition.book.status === 'PENDING_REVIEW' ? 'APPROVED' : edition.book.status },
  };
}

/** What the desk may correct: a seller's patch (04-04) without « Ce n'est pas celui-ci ». */
export type ReferenceCorrection = Omit<EditionPatchDto, 'notADuplicate'>;

const WORK_FIELDS = ['title', 'author', 'language', 'rayon', 'summary'] as const;
const EDITION_FIELDS = ['isbn', 'publisher', 'publishedYear', 'format', 'pages'] as const;
type Field = (typeof WORK_FIELDS)[number] | (typeof EDITION_FIELDS)[number];
type Values = Partial<Record<Field, string | number | null>>;

/**
 * « Corriger »: the admin's corrections of the pending `edition`, before it is approved (the
 * caller approves it next, in the same transaction). The rules of a seller's correction (04-04):
 * the ISBN checked (400 `ISBN_INVALID`) and one edition per ISBN (409 `ISBN_EXISTS`, naming the
 * edition holding it, for the desk only); the work's fields only while the work itself waits (409
 * `WORK_APPROVED`: an approved work is edited in epic 10); a new title gives a new slug. No
 * similarity check: the desk sees the duplicates. Answers only the fields that changed, before
 * and after, for the journal; 400 `NOTHING_TO_CORRECT` when none does (P3-10).
 */
export async function correctEdition(tx: Tx, edition: ReviewedEdition, patch: ReferenceCorrection): Promise<{ before: Values; after: Values }> {
  const touchesWork = WORK_FIELDS.some((field) => patch[field] !== undefined);
  if (touchesWork && edition.book.status !== 'PENDING_REVIEW')
    throw new ApiError(HttpStatus.CONFLICT, 'WORK_APPROVED', 'Ce livre est déjà validé : seuls les champs de cette édition se corrigent ici.');
  const typed = { ...patch, ...(patch.isbn !== undefined && { isbn: readIsbn(patch.isbn) }) };
  const current: Values = { ...edition.book, isbn: edition.isbn, publisher: edition.publisher, publishedYear: edition.publishedYear, format: edition.format, pages: edition.pages };
  const before: Values = {};
  const after: Values = {};
  for (const field of [...WORK_FIELDS, ...EDITION_FIELDS]) {
    const value = typed[field];
    if (value === undefined || value === current[field]) continue;
    before[field] = current[field] ?? null;
    after[field] = value;
  }
  if (Object.keys(after).length === 0) throw new ApiError(HttpStatus.BAD_REQUEST, 'NOTHING_TO_CORRECT', 'Aucun champ n’a changé : validez la fiche telle quelle, ou corrigez un champ.');
  if (typeof after.isbn === 'string') await isbnFree(tx, after.isbn);
  const work = WORK_FIELDS.filter((field) => field in after);
  if (work.length) {
    const title = after.title as string | undefined;
    await tx.book.update({
      where: { id: edition.bookId },
      data: { ...Object.fromEntries(work.map((field) => [field, after[field]])), ...(title !== undefined && { slug: await bookSlug(tx, title, edition.bookId) }) },
    });
  }
  const own = EDITION_FIELDS.filter((field) => field in after);
  if (own.length) await tx.bookEdition.update({ where: { id: edition.id }, data: Object.fromEntries(own.map((field) => [field, after[field]])) });
  return { before, after };
}

/**
 * 409 `ISBN_EXISTS` when an edition holds `isbn`, worded by what it is (P3-9): an approved one is
 * merged into, another shop's pending one waits for its own decision. The unique index decides
 * too: a concurrent proposal of this ISBN fails the correction on P2002, and the admin service
 * runs the decision once more, which then finds it here.
 */
export async function isbnFree(tx: Tx, isbn: string): Promise<void> {
  const held = await tx.bookEdition.findUnique({ where: { isbn }, select: { id: true, status: true } });
  if (!held) return;
  const message =
    held.status === 'APPROVED'
      ? 'Une fiche validée du catalogue porte déjà cet ISBN : fusionnez plutôt avec elle.'
      : 'Cet ISBN est déjà en attente de vérification chez une autre boutique : traitez d’abord cette fiche.';
  throw new ApiError(HttpStatus.CONFLICT, 'ISBN_EXISTS', message, { editionId: held.id, status: held.status });
}

/**
 * « Refuser »: the edition REFUSED with the reason (its work too when it waited), and its ISBN
 * given back (kept in `refusedIsbn` for the desk) so the real book can be proposed again (CHECK
 * BookEdition_refused_releases_isbn). Its copies go back to draft through `listings/public`.
 */
export async function refuseEdition(tx: Tx, edition: ReviewedEdition, adminId: string, reason: string): Promise<{ before: Values & { status: string }; after: Values & { status: string; refusedIsbn: string | null } }> {
  await tx.bookEdition.update({
    where: { id: edition.id },
    data: { status: 'REFUSED', isbn: null, refusedIsbn: edition.isbn, ...NO_DUPLICATE, ...reviewed(adminId, reason) },
  });
  if (edition.book.status === 'PENDING_REVIEW') await tx.book.update({ where: { id: edition.bookId }, data: { status: 'REFUSED' } });
  return {
    before: { status: 'PENDING_REVIEW', isbn: edition.isbn },
    after: { status: 'REFUSED', isbn: null, refusedIsbn: edition.isbn },
  };
}

/** Where copies go: an edition and its work (the listing's composite key). */
export type MergeTarget = { editionId: string; bookId: string; title: string };

const targetNotApproved = () =>
  new ApiError(HttpStatus.CONFLICT, 'MERGE_TARGET_NOT_APPROVED', 'La fiche choisie n’est pas (ou plus) une fiche validée du catalogue : choisissez-en une autre.');

/**
 * « Fusionner · même édition »: the approved edition `editionId` of an approved work, locked
 * `FOR SHARE` so it stays while the copies move; 409 `MERGE_TARGET_NOT_APPROVED` when it is
 * unknown, gone, or not approved (merging two approved references is epic 10).
 */
export async function approvedEditionTarget(tx: Tx, editionId: string): Promise<MergeTarget> {
  await tx.$queryRaw`SELECT 1 FROM "BookEdition" WHERE "id" = ${editionId}::uuid FOR SHARE`;
  const target = await tx.bookEdition.findFirst({
    where: { id: editionId, status: 'APPROVED', book: { status: 'APPROVED' } },
    select: { id: true, bookId: true, book: { select: { title: true } } },
  });
  if (!target) throw targetNotApproved();
  return { editionId: target.id, bookId: target.bookId, title: target.book.title };
}

/**
 * Once its copies moved to an approved edition (`listings/public`), the pending edition is
 * deleted, and its work too when it waited and is now empty. Other proposals that named it as
 * their likely duplicate name the target instead (P3-8). A copy still on it makes the delete
 * fail (Listing_editionId_bookId_fkey, ON DELETE RESTRICT): the whole merge rolls back.
 */
export async function removeMergedEdition(tx: Tx, edition: ReviewedEdition, target: MergeTarget): Promise<void> {
  await tx.bookEdition.updateMany({ where: { duplicateOfEditionId: edition.id, NOT: { id: target.editionId } }, data: { duplicateOfEditionId: target.editionId } });
  await tx.bookEdition.delete({ where: { id: edition.id } });
  if (edition.book.status === 'PENDING_REVIEW' && (await tx.bookEdition.count({ where: { bookId: edition.bookId } })) === 0)
    await tx.book.delete({ where: { id: edition.bookId } });
}

/**
 * « Fusionner · autre édition de ce livre »: the pending edition of a new book moves under the
 * approved work `workId` and is approved; its copies' work follows by the composite key
 * (Listing_editionId_bookId_fkey, ON UPDATE CASCADE) in the same statement; the pending work, now
 * empty, is deleted. Only a new book's edition moves (409 `WORK_APPROVED` for « une autre
 * édition » of an approved work: moving it between approved works is epic 10); the target must be
 * an approved work other than its own (409 `MERGE_TARGET_NOT_APPROVED`). A pending work holding
 * another edition is not deleted under it (409 `WORK_HAS_EDITIONS`, P3-6). The caller locked both
 * works first (`lockWorks`).
 */
export async function moveEditionToWork(tx: Tx, edition: ReviewedEdition, workId: string, adminId: string): Promise<MergeTarget> {
  if (edition.book.status !== 'PENDING_REVIEW')
    throw new ApiError(HttpStatus.CONFLICT, 'WORK_APPROVED', 'Cette édition est déjà rattachée à un livre validé : fusionnez-la avec une édition, ou validez-la.');
  const work = await tx.book.findFirst({ where: { id: workId, status: 'APPROVED' }, select: { id: true, title: true } });
  if (!work || work.id === edition.bookId) throw targetNotApproved();
  if ((await tx.bookEdition.count({ where: { bookId: edition.bookId, NOT: { id: edition.id } } })) > 0)
    throw new ApiError(HttpStatus.CONFLICT, 'WORK_HAS_EDITIONS', 'Ce livre en attente porte d’autres éditions : décidez-les d’abord, ou fusionnez cette édition avec une édition validée.');
  await tx.bookEdition.update({
    where: { id: edition.id },
    data: { bookId: work.id, status: 'APPROVED', ...NO_DUPLICATE, ...reviewed(adminId) },
  });
  await tx.book.delete({ where: { id: edition.bookId } });
  return { editionId: edition.id, bookId: work.id, title: work.title };
}

/** A likely duplicate is shown from the score 04-04 suggests from (« Doublon possible (N %) »). */
export const DUPLICATE_SHOWN_FROM = SIMILAR_MIN_SCORE;
