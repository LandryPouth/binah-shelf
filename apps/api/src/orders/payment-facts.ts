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
  /** Whole CFA francs: what the reader pays (books + delivery + their service fee, story 08-03). */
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

/**
 * The same, its row locked first (`FOR UPDATE`) until `tx` ends: a cancel, an expiry or a payment of
 * the order waits for the caller, or the caller reads what it left.
 */
export async function lockPaymentOrder(tx: Prisma.TransactionClient, ref: string): Promise<PaymentOrder | null> {
  await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "ref" = ${ref} FOR UPDATE`;
  return paymentOrder(tx, ref);
}

/**
 * The order's shop, its row held `FOR SHARE` until `tx` ends, the order's row already locked by the
 * caller: a suspension in flight waits for the caller, or the caller sees it. Shared only: the shop's
 * own writes hold its row shared and then wait for the order. Answers its status.
 */
export async function lockOrderShop(tx: Prisma.TransactionClient, orderId: string): Promise<string | undefined> {
  const [shop] = await tx.$queryRaw<Array<{ status: string }>>`
    SELECT s."status"::text AS "status" FROM "Store" s JOIN "Order" o ON o."storeId" = s."id"
    WHERE o."id" = ${orderId}::uuid FOR SHARE OF s`;
  return shop?.status;
}

/**
 * Whether the order's shop can still take it, its order's row already locked by the caller. A shop
 * suspended since the order was placed cannot (story 10-03, review P2); its row is held (`lockOrderShop`).
 */
export async function shopCanTakeOrder(tx: Prisma.TransactionClient, orderId: string): Promise<boolean> {
  return (await lockOrderShop(tx, orderId)) !== 'SUSPENDED';
}

/**
 * The orders whose payment can no longer be refunded, as far as an order says: handed over before
 * `before`, and never disputed (a dispute's refund is 08-07's to close).
 */
export function settledOrderWhere(before: Date): Prisma.OrderWhereInput {
  return { status: 'HANDED_OVER', handedOverAt: { lte: before }, disputes: { none: {} } };
}
