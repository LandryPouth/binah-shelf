import type { Prisma } from '../generated/prisma/client.js';
import type { OrderStatus } from '../generated/prisma/enums.js';

/**
 * What `payments` may know of an order (story 08-01): who pays, how much, until when, and the
 * number written at checkout to prefill « Payer ». Nothing of the shop, the address or the lines.
 */
export type PaymentOrder = {
  id: string;
  ref: string;
  buyerId: string;
  status: OrderStatus;
  /** Whole CFA francs: what the reader pays (books + delivery; fees arrive with 08-03). */
  totalXaf: number;
  /** When the holds end unless paid. */
  holdExpiresAt: Date;
  /** E.164 (`+237…`) or null: the prefill only, never trusted as the paying number. */
  recipientPhone: string | null;
};

const SELECT = { id: true, ref: true, buyerId: true, status: true, totalXaf: true, holdExpiresAt: true, recipientPhone: true } as const satisfies Prisma.OrderSelect;

/**
 * The order `ref` for a payment, or null when unknown. The caller decides who may see it (its
 * buyer only): this function answers any order, so it is never exposed as a route.
 */
export async function paymentOrder(db: Pick<Prisma.TransactionClient, 'order'>, ref: string): Promise<PaymentOrder | null> {
  return db.order.findUnique({ where: { ref }, select: SELECT });
}

/** The same facts by the order's id (the polling job). */
export async function paymentOrderById(db: Pick<Prisma.TransactionClient, 'order'>, id: string): Promise<PaymentOrder | null> {
  return db.order.findUnique({ where: { id }, select: SELECT });
}
