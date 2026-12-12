import type { OrderStatus } from '../generated/prisma/enums.js';

/**
 * Whether the shop and the buyer may reach each other (owner's decision of 12/12/2026): from the
 * shop's acceptance on, never before. One rule in `orders`: story 07-07 returns the buyer's phone
 * on the parcel's page only then; story 11-08 adds the shop's WhatsApp on the reader's side with
 * it; epic 09 adds its later statuses here.
 */
const CONTACT_OPEN: readonly OrderStatus[] = ['ACCEPTED', 'READY_FOR_HANDOVER'];

export function contactOpen(status: OrderStatus): boolean {
  return CONTACT_OPEN.includes(status);
}
