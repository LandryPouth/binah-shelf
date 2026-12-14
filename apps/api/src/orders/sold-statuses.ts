import type { OrderStatus } from '../generated/prisma/enums.js';

/**
 * The statuses of an order that is paid and not cancelled: `markPaid` answers « already paid » on
 * them (story 07-06), and « Les plus demandés » counts their buyers (story 16-03). Story 09-01 adds
 * `HANDED_OVER`: a parcel handed over stays paid for both.
 */
export const SOLD_STATUSES: readonly OrderStatus[] = ['PAID', 'ACCEPTED', 'READY_FOR_HANDOVER', 'HANDED_OVER'];
