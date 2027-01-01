import type { Prisma } from '../generated/prisma/client.js';
import type { OrderStatus } from '../generated/prisma/enums.js';

/**
 * What `payments` reads of an order to hold and release its money (stories 08-04, 08-13): its
 * parties, its status and dates, and its amounts as frozen at its creation. It answers any order:
 * the caller decides who may see it, and it is never exposed as a route.
 */
export type EscrowFacts = {
  id: string;
  ref: string;
  buyerId: string;
  storeId: string;
  storeName: string;
  status: OrderStatus;
  paidAt: Date | null;
  handedOverAt: Date | null;
  booksXaf: number;
  deliveryFeeXaf: number;
  buyerFeeXaf: number;
  shopFeeXaf: number;
  totalXaf: number;
};

const SELECT = {
  id: true,
  ref: true,
  buyerId: true,
  storeId: true,
  status: true,
  paidAt: true,
  handedOverAt: true,
  booksXaf: true,
  deliveryFeeXaf: true,
  buyerFeeXaf: true,
  shopFeeXaf: true,
  totalXaf: true,
  store: { select: { name: true } },
} as const satisfies Prisma.OrderSelect;

type Row = Prisma.OrderGetPayload<{ select: typeof SELECT }>;
const factsOf = ({ store, ...order }: Row): EscrowFacts => ({ ...order, storeName: store.name });

export async function escrowFacts(db: Pick<Prisma.TransactionClient, 'order'>, orderId: string): Promise<EscrowFacts | null> {
  const row = await db.order.findUnique({ where: { id: orderId }, select: SELECT });
  return row ? factsOf(row) : null;
}

/** The same by its ref, for the routes that say where the money stands. */
export async function escrowFactsByRef(db: Pick<Prisma.TransactionClient, 'order'>, ref: string): Promise<EscrowFacts | null> {
  const row = await db.order.findUnique({ where: { ref }, select: SELECT });
  return row ? factsOf(row) : null;
}

/**
 * The same, its row locked first (`FOR UPDATE`) until `tx` ends: a dispute being opened or answered,
 * a handover and a payment of the order wait for the caller, or the caller reads what they left.
 */
export async function lockEscrowFacts(tx: Prisma.TransactionClient, orderId: string): Promise<EscrowFacts | null> {
  await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${orderId}::uuid FOR UPDATE`;
  return escrowFacts(tx, orderId);
}

/** The statuses of a paid order whose books are still at the shop. */
const NOT_HANDED_OVER = ['PAID', 'ACCEPTED', 'READY_FOR_HANDOVER'] as const satisfies readonly OrderStatus[];

const notHandedOver = (paidBefore: Date) => ({ status: { in: [...NOT_HANDED_OVER] }, paidAt: { lte: paidBefore } }) satisfies Prisma.OrderWhereInput;

/** Every order paid at `paidBefore` or earlier and still not handed over, by id only: the desk's count. */
export async function notHandedOverIds(db: Pick<Prisma.TransactionClient, 'order'>, paidBefore: Date): Promise<string[]> {
  return (await db.order.findMany({ where: notHandedOver(paidBefore), select: { id: true } })).map((order) => order.id);
}

/** Among `orderIds`, the orders paid at `paidBefore` or earlier and still not handed over, the oldest payment first. */
export async function notHandedOverAmong(db: Pick<Prisma.TransactionClient, 'order'>, orderIds: readonly string[], paidBefore: Date): Promise<EscrowFacts[]> {
  const rows = await db.order.findMany({
    where: { id: { in: [...orderIds] }, ...notHandedOver(paidBefore) },
    orderBy: [{ paidAt: 'asc' }, { id: 'asc' }],
    select: SELECT,
  });
  return rows.map(factsOf);
}
