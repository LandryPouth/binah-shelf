import type { Prisma } from '../generated/prisma/client.js';
import type { OrderStatus } from '../generated/prisma/enums.js';

/**
 * The whole status machine of epic 07 (dossier §10.1), written once (story 07-01). Stories 07-05
 * (expiry, cancel), 07-06 (paid, accepted) and 07-07 (ready) and 09-01 (handed over) only call
 * `transition`; the disputes of epic 09 add their steps here.
 */
export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  PENDING_PAYMENT: ['PAYMENT_EXPIRED', 'CANCELLED', 'PAID'],
  PAYMENT_EXPIRED: [],
  CANCELLED: [],
  PAID: ['ACCEPTED'],
  ACCEPTED: ['READY_FOR_HANDOVER'],
  READY_FOR_HANDOVER: ['HANDED_OVER'],
  HANDED_OVER: [],
};

/** Whether the machine moves an order from `from` to `to`. */
export function canMove(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

/**
 * Moves `order` from the status it was read with to `to`, in `tx`: a conditional update (only
 * while the order still has `order.status`), then its history row. `true` once moved; `false`
 * when another transaction moved it first (nothing written). A move the machine does not have
 * throws (a caller's mistake). `actorId`: who moved it, null for the system (an expiry, a payment).
 */
export async function transition(
  tx: Prisma.TransactionClient,
  order: { id: string; status: OrderStatus },
  to: OrderStatus,
  actorId: string | null,
  now: Date,
): Promise<boolean> {
  if (!canMove(order.status, to)) throw new RangeError(`An order cannot move from ${order.status} to ${to}`);
  const { count } = await tx.order.updateMany({ where: { id: order.id, status: order.status }, data: { status: to } });
  if (count === 0) return false;
  await tx.orderStatusHistory.create({ data: { orderId: order.id, from: order.status, to, at: now, actorId } });
  return true;
}
