/**
 * What other API modules may use from `orders` (boundaries of epic 07): the module, and the order
 * side of a payment (story 07-06): `OrderPayments.markPaid`, for epic 08's verified webhook (and the
 * dev script `order:mark-paid` until then). Everything else is internal.
 */
export { OrdersModule } from '../orders.module.js';
export { OrderPayments, type MarkPaidResult } from '../mark-paid.js';
