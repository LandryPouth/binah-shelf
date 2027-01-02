/**
 * What other API modules may use from `orders` (boundaries of epic 07): the module, and the order
 * side of a payment (story 07-06): `OrderPayments.markPaid` / `markPaidIn`, for epic 08's polling
 * job (story 08-01: only the server, reading the provider, pays an order) and the dev script
 * `order:mark-paid`. Everything else is internal.
 */
export { OrdersModule } from '../orders.module.js';
export { OrderPayments, type MarkPaidResult } from '../mark-paid.js';
// Story 08-01: what `payments` reads of an order (buyer, status, total, hold end, the number to prefill).
export { lockOrderShop, lockPaymentOrder, paymentOrder, type PaymentOrder, settledOrderWhere, shopCanTakeOrder } from '../payment-facts.js';
// Story 08-01: `payments` says here that an order is being paid, so its reader cannot cancel it.
export { OrderCancelGuards } from '../order-cancel-guards.js';
// `OrderExpiry` and the job's name are exported for the e2e of story 07-05 only (it runs the
// sweep at a chosen time and checks the job is registered); no other module calls them.
export { ORDER_EXPIRY_SWEEP_JOB, OrderExpiry } from '../order-expiry.service.js';
// Story 09-03: the owner's handover by hand, for the admin desk (`admin/orders.controller.ts`).
export { OwnerHandoverModule } from '../owner-handover.module.js';
export { OwnerHandover } from '../owner-handover.service.js';
export { OwnerHandoverDto, OwnerOrderDto } from '../owner-handover.dto.js';
// The connected home (story 11-07): the reader's order on its way, the copies they bought, their last delivery place.
export { boughtCopies, type BoughtCopy, type DeliveryPlace, lastDeliveryPlace, orderOnItsWay, type OrderOnItsWay } from '../home-read.js';
export { OrderPickupWindowDto } from '../orders.dto.js';
// Story 09-04: what `disputes` reads of an order (parties, status, window dates, lines); it decides who may see it.
export { disputeOrder, disputeOrderById, type DisputeOrder, type DisputeOrderItem } from '../dispute-facts.js';
// Story 09-05: the owner's desk — an order's steps and buyer's name, and the queue's refs and shop names.
export { disputeOrderLabels, disputeOrderSteps, type DisputeOrderSteps } from '../dispute-facts.js';
// Stories 08-04, 08-13: what `payments` reads of an order to hold and release its money.
export { type EscrowFacts, escrowFacts, escrowFactsByRef, lockEscrowFacts, notHandedOverAmong, notHandedOverWhere } from '../escrow-facts.js';
// Story 08-16: the provider's fee expected on the orders paid in a period, beside what the owner records.
export { expectedProviderFeeXaf } from '../fee-facts.js';
// Story 18-01: what `reputation` reads of an order (handovers, missed deadlines, a shared number as a boolean).
export { handedOverSince, type HandedOverOrder, missedDeadlines, type MissedDeadline, reliabilityOrder, type ReliabilityOrder } from '../reliability-facts.js';
