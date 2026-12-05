import type { ListingStatus, ReferenceStatus } from '../generated/prisma/enums.js';

/**
 * Where a copy stands for its seller in « Mes livres » (story 04-06), each with its word:
 * « Brouillon », « En attente de vérification », « En ligne », « Épuisé », « Retiré », « Fiche refusée ».
 */
export const SHOWN_STATUSES = ['DRAFT', 'WAITING_REVIEW', 'ONLINE', 'SOLD_OUT', 'WITHDRAWN', 'REFUSED'] as const;
export type ShownStatus = (typeof SHOWN_STATUSES)[number];

/**
 * The copy's shown status from its own status and quantity and its reference's (edition and
 * work): withdrawn first (whatever its reference), then a refused reference (its copies were
 * set back to draft by the desk, 04-05), then draft, then a published copy waiting for its
 * reference, sold out (quantity 0, epic 05), online.
 */
export function shownStatus(
  copy: { status: ListingStatus; quantity: number },
  reference: { edition: ReferenceStatus; work: ReferenceStatus },
): ShownStatus {
  if (copy.status === 'WITHDRAWN') return 'WITHDRAWN';
  if (reference.edition === 'REFUSED' || reference.work === 'REFUSED') return 'REFUSED';
  if (copy.status === 'DRAFT') return 'DRAFT';
  if (reference.edition !== 'APPROVED' || reference.work !== 'APPROVED') return 'WAITING_REVIEW';
  return copy.quantity > 0 ? 'ONLINE' : 'SOLD_OUT';
}

/** Only a draft never published may be deleted: a copy once public may be on a reader's shelf (and, later, in an order). */
export const deletable = (copy: { status: ListingStatus; publishedAt: Date | null }) => copy.status === 'DRAFT' && copy.publishedAt === null;
