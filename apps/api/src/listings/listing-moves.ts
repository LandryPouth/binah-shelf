import { allowedPhotoUrl } from '../catalog/public/index.js';
import type { BookCondition, ListingStatus, Prisma } from '../generated/prisma/client.js';

/*
 * The copies of a proposed reference, as the desk sees and moves them (story 04-05). `listings`
 * is the only writer of Listing: the admin service calls these inside its own transaction, so a
 * merge or a refusal moves the copies and decides the reference together, or not at all. A copy
 * keeps its id through a move: a reader's shelf row (ShelfItem) still holds it.
 */

type Tx = Prisma.TransactionClient;
type Db = Pick<Prisma.TransactionClient, 'listing'>;

/** Thumbnails a desk row shows at most (board Admin-guichet: three). */
export const DESK_THUMBNAILS_MAX = 3;

/** A copy as the desk's detail lists it: its shop by name, its main photo when the readers could see it. */
export type DeskCopy = {
  id: string;
  editionId: string;
  condition: BookCondition;
  priceXaf: number;
  status: ListingStatus;
  photoUrl: string | null;
  shopName: string;
};

/** The copies of each edition of `editionIds`, oldest first, any status. */
export async function copiesOfEditions(db: Db, editionIds: string[]): Promise<Map<string, DeskCopy[]>> {
  const byEdition = new Map<string, DeskCopy[]>();
  if (editionIds.length === 0) return byEdition;
  const rows = await db.listing.findMany({
    where: { editionId: { in: editionIds } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, editionId: true, condition: true, priceXaf: true, status: true, photoUrl: true, store: { select: { name: true } } },
  });
  for (const { store, photoUrl, ...row } of rows) {
    const copies = byEdition.get(row.editionId) ?? [];
    copies.push({ ...row, photoUrl: allowedPhotoUrl(photoUrl), shopName: store.name });
    byEdition.set(row.editionId, copies);
  }
  return byEdition;
}

/**
 * « Fusionner »: every copy of the edition `fromEditionId` now names the edition `to` (and its
 * work, the composite key). Their status is kept: a published copy of an approved reference is
 * public at once. Answers the copies moved.
 */
export async function moveCopies(tx: Tx, fromEditionId: string, to: { editionId: string; bookId: string }): Promise<string[]> {
  const ids = (await tx.listing.findMany({ where: { editionId: fromEditionId }, select: { id: true }, orderBy: { id: 'asc' } })).map((l) => l.id);
  if (ids.length) await tx.listing.updateMany({ where: { id: { in: ids } }, data: { editionId: to.editionId, bookId: to.bookId } });
  return ids;
}

/**
 * « Refuser »: every published copy of the edition `editionId` back to draft (the seller sees why
 * in « Mes livres », 04-06); a draft stays one, a copy its seller withdrew stays withdrawn. Answers
 * the copies drafted.
 */
export async function draftCopies(tx: Tx, editionId: string): Promise<string[]> {
  const ids = (await tx.listing.findMany({ where: { editionId, status: 'PUBLISHED' }, select: { id: true }, orderBy: { id: 'asc' } })).map((l) => l.id);
  if (ids.length) await tx.listing.updateMany({ where: { id: { in: ids } }, data: { status: 'DRAFT' } });
  return ids;
}
