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

/** A copy as the desk's detail lists it: its shop by name, its main photo and all its photos in order (04-03), each only when the readers could see it. */
export type DeskCopy = {
  id: string;
  editionId: string;
  storeId: string;
  condition: BookCondition;
  priceXaf: number;
  status: ListingStatus;
  photoUrl: string | null;
  photos: string[];
  shopName: string;
};

/** A copy a decision moved or drafted, and its shop (each other shop is told too, P3-13). */
export type DecidedCopy = { id: string; storeId: string };

/** The copies of each edition of `editionIds`, oldest first, any status. */
export async function copiesOfEditions(db: Db, editionIds: string[]): Promise<Map<string, DeskCopy[]>> {
  const byEdition = new Map<string, DeskCopy[]>();
  if (editionIds.length === 0) return byEdition;
  const rows = await db.listing.findMany({
    where: { editionId: { in: editionIds } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      editionId: true,
      storeId: true,
      condition: true,
      priceXaf: true,
      status: true,
      photoUrl: true,
      photos: { orderBy: { position: 'asc' }, select: { url: true } },
      store: { select: { name: true } },
    },
  });
  for (const { store, photoUrl, photos, ...row } of rows) {
    const copies = byEdition.get(row.editionId) ?? [];
    const shown = photos.flatMap((photo) => allowedPhotoUrl(photo.url) ?? []);
    copies.push({ ...row, photoUrl: allowedPhotoUrl(photoUrl), photos: shown, shopName: store.name });
    byEdition.set(row.editionId, copies);
  }
  return byEdition;
}

/**
 * « Fusionner »: every copy of the edition `fromEditionId` now names the edition `to` (and its
 * work, the composite key). Their status is kept: a published copy of an approved reference is
 * public at once, and its photos (ListingPhoto) stay with it. Answers the copies moved.
 */
export async function moveCopies(tx: Tx, fromEditionId: string, to: { editionId: string; bookId: string }): Promise<DecidedCopy[]> {
  const copies = await tx.listing.findMany({ where: { editionId: fromEditionId }, select: { id: true, storeId: true }, orderBy: { id: 'asc' } });
  if (copies.length) await tx.listing.updateMany({ where: { id: { in: copies.map((c) => c.id) } }, data: { editionId: to.editionId, bookId: to.bookId } });
  return copies;
}

/** The copies of the edition `editionId`, any status: what a merge « autre édition » carries along with its edition. */
export function copiesOfEdition(tx: Tx, editionId: string): Promise<DecidedCopy[]> {
  return tx.listing.findMany({ where: { editionId }, select: { id: true, storeId: true }, orderBy: { id: 'asc' } });
}

/**
 * « Refuser »: every published copy of the edition `editionId` back to draft (the seller sees why
 * in « Mes livres », 04-06); a draft stays one, a copy its seller withdrew stays withdrawn. One
 * statement, the status in its condition: a copy its seller withdraws while the refusal waits on
 * its row is read again once free, and stays withdrawn (review 04-06, P3-1). Answers the copies
 * drafted.
 */
export async function draftCopies(tx: Tx, editionId: string): Promise<DecidedCopy[]> {
  const copies = await tx.listing.updateManyAndReturn({ where: { editionId, status: 'PUBLISHED' }, data: { status: 'DRAFT' }, select: { id: true, storeId: true } });
  return copies.sort((a, b) => a.id.localeCompare(b.id));
}
