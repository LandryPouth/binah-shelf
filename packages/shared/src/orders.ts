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

/** « BNH-DDMM-NNNN »: an order's reference as the API writes it. */
export const ORDER_REF_PATTERN = /^BNH-\d{4}-\d{4}$/;
