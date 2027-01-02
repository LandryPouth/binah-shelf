import type { Prisma } from '../generated/prisma/client.js';
import type { OrderStatus } from '../generated/prisma/enums.js';

/*
 * What `reputation` reads of orders (story 18-01). Reads only. No phone number leaves this module:
 * a shared number is answered as one boolean.
 */

type Db = Pick<Prisma.TransactionClient, 'order'>;

export type HandedOverOrder = { id: string; buyerId: string; storeId: string; handedOverAt: Date };

/** The orders handed over since `from`, oldest first (ties by id), `limit` of them after `after`. */
export async function handedOverSince(db: Db, from: Date, after: HandedOverOrder | undefined, limit: number): Promise<HandedOverOrder[]> {
  const rows = await db.order.findMany({
    where: {
      status: 'HANDED_OVER',
      handedOverAt: { gte: from },
      ...(after ? { OR: [{ handedOverAt: { gt: after.handedOverAt } }, { handedOverAt: after.handedOverAt, id: { gt: after.id } }] } : {}),
    },
    orderBy: [{ handedOverAt: 'asc' }, { id: 'asc' }],
    take: limit,
    select: { id: true, buyerId: true, storeId: true, handedOverAt: true },
  });
  return rows.flatMap((row) => (row.handedOverAt ? [{ ...row, handedOverAt: row.handedOverAt }] : []));
}

export type ReliabilityOrder = {
  ref: string;
  buyerId: string;
  storeId: string;
  booksXaf: number;
  items: { id: string; quantity: number; unitPriceXaf: number }[];
  /** The buyer owns the shop, or the recipient's number is the shop's. */
  selfDealt: boolean;
};

/** One order as the reliability job judges it; null for an unknown id. */
export async function reliabilityOrder(db: Db, orderId: string): Promise<ReliabilityOrder | null> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      ref: true,
      buyerId: true,
      storeId: true,
      booksXaf: true,
      recipientPhone: true,
      items: { select: { id: true, quantity: true, unitPriceXaf: true } },
      store: { select: { ownerId: true, phone: true } },
    },
  });
  if (!order) return null;
  const { recipientPhone, store, ...facts } = order;
  return { ...facts, selfDealt: facts.buyerId === store.ownerId || (recipientPhone !== null && recipientPhone === store.phone) };
}

/** From the payment on: the statuses of an order whose shop had to accept it. */
const PAID_ON: readonly OrderStatus[] = ['PAID', 'ACCEPTED', 'READY_FOR_HANDOVER', 'HANDED_OVER'];

export type MissedDeadline = { id: string; ref: string; storeId: string; paidAt: Date; acceptBy: Date; acceptedAt: Date | null };

/**
 * The orders paid since `from` whose acceptance deadline passed by `now` without an acceptance in
 * time (never accepted, or accepted after `acceptBy`), by payment, `limit` of them after `after`.
 * The index on (`status`, `paidAt`) serves it.
 */
export async function missedDeadlines(db: Db, from: Date, now: Date, after: MissedDeadline | undefined, limit: number): Promise<MissedDeadline[]> {
  const rows = await db.order.findMany({
    where: {
      status: { in: [...PAID_ON] },
      paidAt: { gte: from },
      acceptBy: { lte: now },
      AND: [
        { OR: [{ acceptedAt: null }, { acceptedAt: { gt: db.order.fields.acceptBy } }] },
        ...(after ? [{ OR: [{ paidAt: { gt: after.paidAt } }, { paidAt: after.paidAt, id: { gt: after.id } }] }] : []),
      ],
    },
    orderBy: [{ paidAt: 'asc' }, { id: 'asc' }],
    take: limit,
    select: { id: true, ref: true, storeId: true, paidAt: true, acceptBy: true, acceptedAt: true },
  });
  return rows.flatMap((row) => (row.paidAt && row.acceptBy ? [{ ...row, paidAt: row.paidAt, acceptBy: row.acceptBy }] : []));
}
