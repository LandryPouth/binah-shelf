import { hasStock } from '../catalog/public/index.js';
import type { ListingStatus, ReferenceStatus } from '../generated/prisma/enums.js';

/**
 * Where a copy stands for its seller in « Mes livres » (story 04-06), each with its word:
 * « Brouillon », « En attente de vérification », « En ligne », « Épuisé », « Retiré », « Fiche refusée ».
 */
export const SHOWN_STATUSES = ['DRAFT', 'WAITING_REVIEW', 'ONLINE', 'SOLD_OUT', 'WITHDRAWN', 'REFUSED'] as const;
export type ShownStatus = (typeof SHOWN_STATUSES)[number];

/** A copy's reference, its edition's and its work's statuses. */
type Reference = { edition: ReferenceStatus; work: ReferenceStatus };

/** Whether the desk refused the copy's reference (its edition or its work, 04-05). */
export const referenceRefused = (reference: Reference) => reference.edition === 'REFUSED' || reference.work === 'REFUSED';

/**
 * The copy's shown status from its own status and quantity and its reference's (edition and
 * work): a refused reference first, whatever the copy's status (the desk set its published
 * copies back to draft, 04-05; one its seller had withdrawn stays withdrawn, review 04-06 P2-1:
 * either way the seller reads the desk's reason and picks another edition), then withdrawn, then
 * draft, then a published copy waiting for its reference, sold out (epic 05), online.
 */
export function shownStatus(copy: { status: ListingStatus; quantity: number }, reference: Reference): ShownStatus {
  if (referenceRefused(reference)) return 'REFUSED';
  if (copy.status === 'WITHDRAWN') return 'WITHDRAWN';
  if (copy.status === 'DRAFT') return 'DRAFT';
  if (reference.edition !== 'APPROVED' || reference.work !== 'APPROVED') return 'WAITING_REVIEW';
  return hasStock(copy) ? 'ONLINE' : 'SOLD_OUT';
}

/**
 * Whether the seller may delete the copy: a draft never published; or a copy not public of a
 * refused reference, even one published once (decided by the human on 05/12/2026, review 04-06
 * D1): readers only ever see a copy of an approved reference, so none kept it; the seller then
 * proposes the book again through « Ajouter un livre ». Any other copy once public may be on a
 * reader's shelf (and, later, in an order): it is withdrawn, never deleted.
 */
export function deletable(copy: { status: ListingStatus; publishedAt: Date | null }, reference: Reference): boolean {
  if (copy.status === 'PUBLISHED') return false;
  if (referenceRefused(reference)) return true;
  return copy.status === 'DRAFT' && copy.publishedAt === null;
}
