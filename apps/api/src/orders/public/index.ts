/**
 * What other API modules may use from `orders` (boundaries of epic 07). Nothing yet: epic 08's
 * payment gains `markPaid` here (story 07-06). Everything else is internal.
 */
export { OrdersModule } from '../orders.module.js';
// `OrderExpiry` and the job's name are exported for the e2e of story 07-05 only (it runs the
// sweep at a chosen time and checks the job is registered); no other module calls them.
export { ORDER_EXPIRY_SWEEP_JOB, OrderExpiry } from '../order-expiry.service.js';
