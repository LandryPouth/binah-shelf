/**
 * What other API modules may use from `orders` (boundaries of epic 07): the module, and the order
 * side of a payment (story 07-06): `OrderPayments.markPaid`, for epic 08's verified webhook (and the
 * dev script `order:mark-paid` until then). Everything else is internal.
 */
export { OrdersModule } from '../orders.module.js';
export { OrderPayments, type MarkPaidResult } from '../mark-paid.js';
// `OrderExpiry` and the job's name are exported for the e2e of story 07-05 only (it runs the
// sweep at a chosen time and checks the job is registered); no other module calls them.
export { ORDER_EXPIRY_SWEEP_JOB, OrderExpiry } from '../order-expiry.service.js';
// Story 09-03: the owner's handover by hand, for the admin desk (`admin/orders.controller.ts`).
export { OwnerHandoverModule } from '../owner-handover.module.js';
export { OwnerHandover } from '../owner-handover.service.js';
export { OwnerHandoverDto, OwnerOrderDto } from '../owner-handover.dto.js';
