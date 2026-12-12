/**
 * An order's statuses (dossier §10.1, story 07-01) and how a reader reads them. The API's enum
 * `OrderStatus` has the same values; its moves are written once, in
 * `apps/api/src/orders/order-transitions.ts`.
 */
export const ORDER_STATUSES = ['PENDING_PAYMENT', 'PAYMENT_EXPIRED', 'CANCELLED', 'PAID', 'ACCEPTED', 'READY_FOR_HANDOVER'] as const;
export type OrderStatusName = (typeof ORDER_STATUSES)[number];

/** « Commande BNH-2611-0482 · en attente de paiement » (boards Commandes and Vendeur-colis). */
export const ORDER_STATUS_LABELS: Record<OrderStatusName, string> = {
  PENDING_PAYMENT: 'en attente de paiement',
  PAYMENT_EXPIRED: 'paiement expiré',
  CANCELLED: 'annulée',
  PAID: 'payée',
  ACCEPTED: 'acceptée',
  READY_FOR_HANDOVER: 'prête à remettre',
};

/**
 * The statuses in which the buyer and the shop may reach each other on WhatsApp (story 11-08,
 * owner 12/12/2026): from the shop's « Accepter » on. The API decides (`contactOpen` in
 * `apps/api/src/orders/contact.ts`); this mirror only picks the web's wording. Epic 09 adds its
 * later statuses to both.
 */
export const CONTACT_OPEN_STATUSES: readonly OrderStatusName[] = ['ACCEPTED', 'READY_FOR_HANDOVER'];

/** « BNH-DDMM-NNNN »: an order's reference as the API writes it. */
export const ORDER_REF_PATTERN = /^BNH-\d{4}-\d{4}$/;

/**
 * The tabs of « Mes commandes » (story 07-05) and the statuses each holds: « Toutes », « En cours »
 * (unpaid, paid, in preparation, ready), « Reçues » (epic 09 writes its statuses; empty until then).
 * The API's `ORDER_TABS` (apps/api/src/orders/order-tabs.ts) is the same.
 */
export const ORDER_TABS = {
  all: ['PENDING_PAYMENT', 'PAYMENT_EXPIRED', 'CANCELLED', 'PAID', 'ACCEPTED', 'READY_FOR_HANDOVER'],
  active: ['PENDING_PAYMENT', 'PAID', 'ACCEPTED', 'READY_FOR_HANDOVER'],
  received: [],
} as const satisfies Record<string, readonly OrderStatusName[]>;
export type OrderTab = keyof typeof ORDER_TABS;
export const ORDER_TAB_NAMES = ['all', 'active', 'received'] as const satisfies readonly OrderTab[];
