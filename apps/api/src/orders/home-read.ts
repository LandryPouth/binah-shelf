import type { Prisma } from '../generated/prisma/client.js';
import type { City, DeliveryDelay, HandoverMode, OrderStatus } from '../generated/prisma/enums.js';
import type { OrderPickupWindowDto } from './orders.dto.js';
import { pickupWindow } from './pickup-window.js';
import { SOLD_STATUSES } from './sold-statuses.js';

/**
 * What the connected home (story 11-07, module `home`) reads of a reader's orders, through
 * `orders/public`: the order on its way (« En route »), the copies they bought (never suggested
 * again, and their rayons and authors are signals), and where they last had a book delivered (the
 * greeting's place). The reader's own data only: every read is keyed on `buyerId` / `userId`.
 */
type Db = Pick<Prisma.TransactionClient, 'order' | 'orderItem' | 'deliveryAddress'>;

/** « En route »: the latest paid order not yet handed over, as its snapshot froze it (story 07-04, 12-08). */
export type OrderOnItsWay = {
  /** « BNH-2611-0042 »: the order's page (`/orders/{ref}`). */
  ref: string;
  status: OrderStatus;
  /** The first book's title, and how many other books the order holds. */
  title: string;
  /** The first book's language as ordered (story 15-15); null: none was kept. */
  language: string | null;
  otherBooks: number;
  storeName: string;
  mode: HandoverMode;
  /** The zone's delay as data (12-08); null on an old row: `delayLabel`, frozen in French, is shown. */
  delay: DeliveryDelay | null;
  delayLabel: string | null;
  /** Pickup: the half-day chosen, as data; else its frozen label. */
  pickupWindow: OrderPickupWindowDto | null;
  pickupSlot: string | null;
};

/** A copy the reader bought (paid), and when. */
export type BoughtCopy = { listingId: string; paidAt: Date };

/** The district and city of the reader's last used delivery address. */
export type DeliveryPlace = { city: City; district: string };

/** Paid and not yet handed over: the statuses « En route » shows (epic 09 adds the handover's). */
const ON_ITS_WAY: OrderStatus[] = ['PAID', 'ACCEPTED', 'READY_FOR_HANDOVER'];

/** The reader's order on its way, the latest paid first; null when none. */
export async function orderOnItsWay(db: Db, userId: string): Promise<OrderOnItsWay | null> {
  const order = await db.order.findFirst({
    where: { buyerId: userId, status: { in: ON_ITS_WAY } },
    orderBy: [{ paidAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }, { id: 'desc' }],
    select: {
      ref: true,
      status: true,
      mode: true,
      delay: true,
      delayLabel: true,
      pickupDay: true,
      pickupFrom: true,
      pickupTo: true,
      pickupSlot: true,
      store: { select: { name: true } },
      items: { orderBy: [{ unitPriceXaf: 'desc' }, { id: 'asc' }], select: { title: true, language: true } },
    },
  });
  if (!order || order.items.length === 0) return null;
  const pickup = order.mode === 'CUSTOMER_PICKUP';
  return {
    ref: order.ref,
    status: order.status,
    title: order.items[0]!.title,
    language: order.items[0]!.language,
    otherBooks: order.items.length - 1,
    storeName: order.store.name,
    mode: order.mode,
    delay: pickup ? null : order.delay,
    delayLabel: pickup ? null : order.delayLabel,
    pickupWindow: pickup ? pickupWindow(order) : null,
    pickupSlot: pickup ? order.pickupSlot : null,
  };
}

/** The copies of the reader's paid orders (sold statuses), the latest first, at most `limit`. */
export async function boughtCopies(db: Db, userId: string, limit: number): Promise<BoughtCopy[]> {
  const items = await db.orderItem.findMany({
    where: { listingId: { not: null }, order: { buyerId: userId, status: { in: [...SOLD_STATUSES] } } },
    orderBy: [{ order: { paidAt: { sort: 'desc', nulls: 'last' } } }, { id: 'asc' }],
    take: limit,
    select: { listingId: true, order: { select: { paidAt: true, createdAt: true } } },
  });
  return items.map((item) => ({ listingId: item.listingId!, paidAt: item.order.paidAt ?? item.order.createdAt }));
}

/** Where the reader last had a book delivered: their most recently used address. */
export async function lastDeliveryPlace(db: Db, userId: string): Promise<DeliveryPlace | null> {
  return db.deliveryAddress.findFirst({
    where: { userId },
    orderBy: [{ lastUsedAt: 'desc' }, { id: 'desc' }],
    select: { city: true, district: true },
  });
}
