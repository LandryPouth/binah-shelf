import type { OrderStatus } from '../generated/prisma/enums.js';

/**
 * The tabs of « Mes commandes » (story 07-05) and the statuses each holds; the same grouping as
 * `ORDER_TABS` in packages/shared (order-tabs.spec.ts checks it). « Reçues » holds the handed-over
 * orders (story 09-01); « Litige » comes later in epic 09.
 */
export const ORDER_TABS = {
  all: ['PENDING_PAYMENT', 'PAYMENT_EXPIRED', 'CANCELLED', 'PAID', 'ACCEPTED', 'READY_FOR_HANDOVER', 'HANDED_OVER'],
  active: ['PENDING_PAYMENT', 'PAID', 'ACCEPTED', 'READY_FOR_HANDOVER'],
  received: ['HANDED_OVER'],
} as const satisfies Record<string, readonly OrderStatus[]>;

export type OrderTab = keyof typeof ORDER_TABS;
