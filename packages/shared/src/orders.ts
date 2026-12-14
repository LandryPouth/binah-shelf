/**
 * An order's statuses (dossier §10.1, story 07-01) and how a reader reads them. The API's enum
 * `OrderStatus` has the same values; its moves are written once, in
 * `apps/api/src/orders/order-transitions.ts`.
 */
export const ORDER_STATUSES = ['PENDING_PAYMENT', 'PAYMENT_EXPIRED', 'CANCELLED', 'PAID', 'ACCEPTED', 'READY_FOR_HANDOVER', 'HANDED_OVER'] as const;
export type OrderStatusName = (typeof ORDER_STATUSES)[number];

/** « Commande BNH-2611-0482 · en attente de paiement » (boards Commandes and Vendeur-colis). */
export const ORDER_STATUS_LABELS: Record<OrderStatusName, string> = {
  PENDING_PAYMENT: 'en attente de paiement',
  PAYMENT_EXPIRED: 'paiement expiré',
  CANCELLED: 'annulée',
  PAID: 'payée',
  ACCEPTED: 'acceptée',
  READY_FOR_HANDOVER: 'prête à remettre',
  HANDED_OVER: 'remise',
};

/** « BNH-DDMM-NNNN »: an order's reference as the API writes it. */
export const ORDER_REF_PATTERN = /^BNH-\d{4}-\d{4}$/;

/**
 * The tabs of « Mes commandes » (story 07-05) and the statuses each holds: « Toutes », « En cours »
 * (unpaid, paid, in preparation, ready), « Reçues » (handed over, story 09-01).
 * The API's `ORDER_TABS` (apps/api/src/orders/order-tabs.ts) is the same.
 */
export const ORDER_TABS = {
  all: ['PENDING_PAYMENT', 'PAYMENT_EXPIRED', 'CANCELLED', 'PAID', 'ACCEPTED', 'READY_FOR_HANDOVER', 'HANDED_OVER'],
  active: ['PENDING_PAYMENT', 'PAID', 'ACCEPTED', 'READY_FOR_HANDOVER'],
  received: ['HANDED_OVER'],
} as const satisfies Record<string, readonly OrderStatusName[]>;
export type OrderTab = keyof typeof ORDER_TABS;
export const ORDER_TAB_NAMES = ['all', 'active', 'received'] as const satisfies readonly OrderTab[];

/**
 * How a reader receives an order: two modes only (story 07-08, owner's decision of 12/12/2026), the
 * shop delivering itself or the reader collecting at the shop. The API's enum `HandoverMode` has the
 * same values; the web words them through `orders.modes.<mode>` (« Livraison », « Retrait à la boutique »).
 */
export const HANDOVER_MODES = ['CUSTOMER_PICKUP', 'SELLER_DELIVERY'] as const;
export type HandoverModeName = (typeof HANDOVER_MODES)[number];

/**
 * The owner's reason to confirm a handover by hand (story 09-03): the API's bounds, in code points
 * (`apps/api/src/orders/owner-handover.dto.ts`; owner-handover.spec.ts checks they agree).
 */
export const ORDER_HANDOVER_RULES = {
  reasonMin: 10,
  reasonMax: 300,
} as const;
