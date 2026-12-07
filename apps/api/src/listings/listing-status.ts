import { hasStock } from '../catalog/public/index.js';
import type { ListingStatus } from '../generated/prisma/enums.js';

/**
 * Where a copy stands for its seller in « Mes livres » (story 04-06), each with its word:
 * « Brouillon », « En ligne », « Épuisé », « Retiré ». No book sheet is reviewed (story 04-08),
 * so no copy waits for one and none is refused.
 */
export const SHOWN_STATUSES = ['DRAFT', 'ONLINE', 'SOLD_OUT', 'WITHDRAWN'] as const;
export type ShownStatus = (typeof SHOWN_STATUSES)[number];

/**
 * The copy's shown status from its own status and stock: withdrawn, draft, then a published copy
 * sold out or online. Sold out reads the available stock (story 05-02): a copy fully held for a
 * checkout is « Épuisé » for its seller as for readers, its « Réservé » cell saying why.
 */
export function shownStatus(copy: { status: ListingStatus; quantity: number; reservedQuantity: number }): ShownStatus {
  if (copy.status === 'WITHDRAWN') return 'WITHDRAWN';
  if (copy.status === 'DRAFT') return 'DRAFT';
  return hasStock(copy) ? 'ONLINE' : 'SOLD_OUT';
}

/**
 * Whether the seller may delete the copy: a draft never published. Any copy once public may be on
 * a reader's shelf (and, later, in an order): it is withdrawn, never deleted.
 */
export function deletable(copy: { status: ListingStatus; publishedAt: Date | null }): boolean {
  return copy.status === 'DRAFT' && copy.publishedAt === null;
}
