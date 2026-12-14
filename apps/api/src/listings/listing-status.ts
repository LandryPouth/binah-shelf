import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import type { ListingStatus } from '../generated/prisma/enums.js';

/**
 * Where a copy stands for its seller in « Mes livres » (story 04-06), each with its word:
 * « Brouillon », « En ligne », « Épuisé », « Retiré », and « Retiré par Binah Shelf » (story
 * 10-04). No book sheet is reviewed (story 04-08), so no copy waits for one and none is refused.
 */
export const SHOWN_STATUSES = ['DRAFT', 'ONLINE', 'SOLD_OUT', 'WITHDRAWN', 'REMOVED'] as const;
export type ShownStatus = (typeof SHOWN_STATUSES)[number];

/**
 * The copy's shown status from its own status and stock: withdrawn, draft, then a published copy
 * sold out or online. Sold out reads the stock ON HAND, not the available stock readers see
 * (`hasStock`, story 05-02, board `Vendeur-stock`): a copy fully held for a checkout is still on
 * the seller's shelf, « En ligne » with « 1 · paiement en cours » in « Réservé », never « Épuisé »
 * (it may yet come back, the payment may not). Readers find it sold out until the hold ends.
 */
export function shownStatus(copy: { status: ListingStatus; quantity: number }): ShownStatus {
  if (copy.status === 'REMOVED') return 'REMOVED';
  if (copy.status === 'WITHDRAWN') return 'WITHDRAWN';
  if (copy.status === 'DRAFT') return 'DRAFT';
  return copy.quantity > 0 ? 'ONLINE' : 'SOLD_OUT';
}

/**
 * Whether the seller may delete the copy: a draft never published. Any copy once public may be on
 * a reader's shelf (and, later, in an order): it is withdrawn, never deleted.
 */
export function deletable(copy: { status: ListingStatus; publishedAt: Date | null }): boolean {
  return copy.status === 'DRAFT' && copy.publishedAt === null;
}

/**
 * Every seller write on a copy the owner removed (story 10-04: edit, publish, withdraw, delete,
 * photos, stock): 409, nothing changes. Only the owner restores it. `inventory` answers the same
 * code for its own writes (stock-movements.service.ts).
 */
export const listingRemoved = () =>
  new ApiError(HttpStatus.CONFLICT, 'LISTING_REMOVED', 'Binah Shelf a retiré ce livre de la vente : il ne peut plus être modifié. Contactez-nous pour en savoir plus.');
