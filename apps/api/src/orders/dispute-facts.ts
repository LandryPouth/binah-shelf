import type { Prisma } from '../generated/prisma/client.js';
import type { HandoverMode, OrderStatus, StoreStatus } from '../generated/prisma/enums.js';

/** One line of an order, as a dispute names it (story 09-04): the snapshot, never the copy read back. */
export type DisputeOrderItem = {
  id: string;
  listingId: string | null;
  title: string;
  /** The copy's language as ordered (story 15-15); null: none was kept. */
  language: string | null;
  author: string;
  quantity: number;
  unitPriceXaf: number;
  photoUrl: string | null;
  /** The shop's own tick while preparing the parcel (story 07-07), shown to it for `MISSING_BOOK`. */
  pickedAt: Date | null;
};

/**
 * What `disputes` may know of an order (epic 09's boundaries: an order's parties, status, mode,
 * `handedOverAt`): its buyer, its shop and that shop's owner, the dates the dispute window is
 * counted from, and its lines. Nothing about money beyond the books' prices, never the code.
 */
export type DisputeOrder = {
  id: string;
  ref: string;
  buyerId: string;
  storeId: string;
  /** Null for an ownerless seed shop: nobody may answer for it. */
  storeOwnerId: string | null;
  storeName: string;
  /** SUSPENDED (story 10-03): nobody on the shop side is told of the owner's decision (story 09-05). */
  storeStatus: StoreStatus;
  status: OrderStatus;
  mode: HandoverMode;
  acceptedAt: Date | null;
  readyAt: Date | null;
  handedOverAt: Date | null;
  items: DisputeOrderItem[];
};

const SELECT = {
  id: true,
  ref: true,
  buyerId: true,
  storeId: true,
  status: true,
  mode: true,
  acceptedAt: true,
  readyAt: true,
  handedOverAt: true,
  store: { select: { ownerId: true, name: true, status: true } },
  items: {
    orderBy: { id: 'asc' },
    select: { id: true, listingId: true, title: true, language: true, author: true, quantity: true, unitPriceXaf: true, photoUrl: true, pickedAt: true },
  },
} as const satisfies Prisma.OrderSelect;

/**
 * The order `ref` for a dispute, or null when unknown. The caller decides who may see it (the buyer,
 * or the owner of its shop): this function answers any order, so it is never exposed as a route.
 * Inside a transaction, the order's row is locked `FOR SHARE` first: a handover under way (09-01
 * locks it for update) commits before the window is judged, never after.
 */
export async function disputeOrder(db: Prisma.TransactionClient, ref: string, lock = false): Promise<DisputeOrder | null> {
  if (lock) await db.$queryRaw`SELECT 1 FROM "Order" WHERE "ref" = ${ref} FOR SHARE`;
  const row = await db.order.findUnique({ where: { ref }, select: SELECT });
  if (!row) return null;
  const { store, ...order } = row;
  return { ...order, storeOwnerId: store.ownerId, storeName: store.name, storeStatus: store.status };
}

/** The same facts by the order's id (a renderer of the outbox, the escalation sweep). */
export async function disputeOrderById(db: Pick<Prisma.TransactionClient, 'order'>, id: string): Promise<DisputeOrder | null> {
  const row = await db.order.findUnique({ where: { id }, select: SELECT });
  if (!row) return null;
  const { store, ...order } = row;
  return { ...order, storeOwnerId: store.ownerId, storeName: store.name, storeStatus: store.status };
}

/** What the owner's desk adds to a dispute's order (story 09-05): the buyer's name and every step's date. */
export type DisputeOrderSteps = {
  buyerName: string;
  createdAt: Date;
  paidAt: Date | null;
  acceptedAt: Date | null;
  readyAt: Date | null;
  handedOverAt: Date | null;
  /** The handover was confirmed by hand by Binah Shelf (story 09-03). */
  handedOverByAdmin: boolean;
};

/** The order's steps for the owner's dispute page (story 09-05), by the order's id; never the code nor a payment detail. */
export async function disputeOrderSteps(db: Pick<Prisma.TransactionClient, 'order'>, id: string): Promise<DisputeOrderSteps | null> {
  const row = await db.order.findUnique({
    where: { id },
    select: { createdAt: true, paidAt: true, acceptedAt: true, readyAt: true, handedOverAt: true, handedOverByAdmin: true, buyer: { select: { name: true } } },
  });
  if (!row) return null;
  const { buyer, ...steps } = row;
  return { ...steps, buyerName: buyer.name };
}

/** Each order's ref and shop name, by id (the owner's queue of disputes, story 09-05). */
export async function disputeOrderLabels(db: Pick<Prisma.TransactionClient, 'order'>, ids: readonly string[]): Promise<Map<string, { ref: string; storeName: string }>> {
  const rows = await db.order.findMany({ where: { id: { in: [...ids] } }, select: { id: true, ref: true, store: { select: { name: true } } } });
  return new Map(rows.map((row) => [row.id, { ref: row.ref, storeName: row.store.name }]));
}
