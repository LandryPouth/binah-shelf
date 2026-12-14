import type { OrderStatus } from '../generated/prisma/enums.js';

/**
 * The statuses of an order that is paid and not cancelled: `markPaid` answers « already paid » on
 * them (story 07-06), and « Les plus demandés » counts their buyers (story 16-03). A status past
 * `READY_FOR_HANDOVER` (handed over, epic 08/09) must be added here, so both follow.
 */
export const SOLD_STATUSES: readonly OrderStatus[] = ['PAID', 'ACCEPTED', 'READY_FOR_HANDOVER'];
