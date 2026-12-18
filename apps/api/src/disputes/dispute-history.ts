import type { Prisma } from '../generated/prisma/client.js';

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
/** The window of a party's counts on the owner's dispute page (story 09-05). */
export const HISTORY_WINDOW_MS = YEAR_MS;

export type DisputeHistory = {
  reader: { opened: number; refunded: number; decidedAgainst: number };
  shop: { received: number; refunded: number; decidedAgainst: number };
};

const REFUNDED = { outcome: { in: ['REFUND_ALL', 'REFUND_ITEMS'] } } as const satisfies Prisma.DisputeWhereInput;

/**
 * Each party's disputes opened over the 12 months before `now` (story 09-05), the one on screen
 * included: counts only, no label nor score (epic 18 decides what they mean). The reader: what they
 * opened, what was refunded (by the shop or the owner), what the owner decided against them; zero once
 * their account is deleted (the opener is detached). The shop: the disputes on its orders, refunded,
 * decided against it. The shop's side reads `Dispute` through its order's `storeId` (a filter of the
 * relation, never a write to `Order`).
 */
export async function disputeHistory(db: Pick<Prisma.TransactionClient, 'dispute'>, parties: { readerId: string | null; storeId: string }, now: Date): Promise<DisputeHistory> {
  const since = { openedAt: { gt: new Date(now.getTime() - HISTORY_WINDOW_MS) } };
  const reader = parties.readerId ? { ...since, openedById: parties.readerId } : null;
  const shop = { ...since, order: { storeId: parties.storeId } } satisfies Prisma.DisputeWhereInput;
  const count = (where: Prisma.DisputeWhereInput | null) => (where ? db.dispute.count({ where }) : Promise.resolve(0));
  const [opened, readerRefunded, againstReader, received, shopRefunded, againstShop] = await Promise.all([
    count(reader),
    count(reader && { ...reader, ...REFUNDED }),
    count(reader && { ...reader, decidedAgainst: 'READER' }),
    count(shop),
    count({ ...shop, ...REFUNDED }),
    count({ ...shop, decidedAgainst: 'SHOP' }),
  ]);
  return { reader: { opened, refunded: readerRefunded, decidedAgainst: againstReader }, shop: { received, refunded: shopRefunded, decidedAgainst: againstShop } };
}
