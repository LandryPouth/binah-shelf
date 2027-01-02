import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { Prisma } from '../../src/generated/prisma/client.js';
import type { DisputeDecidedAgainst, DisputeOutcome } from '../../src/generated/prisma/enums.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import { cartWorld } from './cart-world.js';
import { proveSecondFactor } from './second-factor.js';

/*
 * What the reliability e2e (story 18-01) builds: accounts, shops with an owner, and orders with their
 * dates written on the row, so a test chooses when a book was handed over or a deadline passed.
 */

export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;

export const ago = (ms: number) => new Date(Date.now() - ms);

/** An instant at `time` in Douala, `days` before today. */
export function douala(daysAgo: number, time: string): Date {
  const today = new Date(Date.now() + HOUR).toISOString().slice(0, 10);
  return new Date(Date.parse(`${today}T${time}:00+01:00`) - daysAgo * DAY);
}

export type Account = { id: string; cookie: string };
export type TestShop = { id: string; slug: string; name: string; phone: string; owner: Account };

export type OrderOptions = {
  handedOverAt?: Date | null;
  paidAt?: Date;
  acceptBy?: Date;
  acceptedAt?: Date | null;
  status?: 'PAID' | 'ACCEPTED' | 'HANDED_OVER';
  /** One line per price; by default one book of 5 000 F. */
  prices?: number[];
  recipientPhone?: string;
};

export function reliabilityWorld(prefix: string, app: () => INestApplication, prisma: () => PrismaService) {
  const cart = cartWorld(prefix, app, prisma);
  const orderIds: string[] = [];
  const storeIds: string[] = [];
  const ownerIds: string[] = [];

  const phone = () => `+2376${String(randomInt(0, 100_000_000)).padStart(8, '0')}`;

  async function shop(label: string): Promise<TestShop> {
    const owner = await cart.reader(`owner-${label}`);
    ownerIds.push(owner.id);
    await prisma().user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() } });
    const made = await cart.shop(`Page 237 ${label}`);
    const number = phone();
    await prisma().store.update({ where: { id: made.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id, phone: number } });
    storeIds.push(made.id);
    return { id: made.id, slug: made.slug, name: made.name, phone: number, owner };
  }

  async function admin(label: string): Promise<Account> {
    const account = await cart.reader(`admin-${label}`);
    ownerIds.push(account.id);
    await prisma().user.update({ where: { id: account.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
    await proveSecondFactor(prisma(), account.id);
    return account;
  }

  async function order(storeId: string, buyerId: string, options: OrderOptions = {}) {
    const { handedOverAt = null, prices = [5_000], status = handedOverAt ? 'HANDED_OVER' : 'PAID' } = options;
    const books = prices.reduce((sum, price) => sum + price, 0);
    const ref = `BNH-${String(randomInt(0, 10_000)).padStart(4, '0')}-${String(randomInt(0, 10_000)).padStart(4, '0')}`;
    const made = await prisma().order.create({
      data: {
        ref,
        buyerId,
        storeId,
        mode: 'CUSTOMER_PICKUP',
        status,
        booksXaf: books,
        totalXaf: books,
        commissionRateBps: 0,
        providerFeeBps: 0,
        buyerShareBps: 10_000,
        buyerFeeXaf: 0,
        shopFeeXaf: 0,
        holdExpiresAt: new Date(Date.now() + 30 * DAY),
        idempotencyKey: randomUUID(),
        paidAt: options.paidAt ?? null,
        acceptBy: options.acceptBy ?? null,
        acceptedAt: options.acceptedAt ?? null,
        handedOverAt,
        recipientPhone: options.recipientPhone ?? null,
        items: {
          create: prices.map((unitPriceXaf, i) => ({
            quantity: 1,
            unitPriceXaf,
            title: `Livre ${i + 1}`,
            author: 'Auteur',
            condition: 'VERY_GOOD' as const,
            storeName: 'Page 237',
            storeDistrict: 'Bastos',
          })),
        },
      },
      select: { id: true, ref: true, items: { select: { id: true, unitPriceXaf: true }, orderBy: { unitPriceXaf: 'asc' } } },
    });
    orderIds.push(made.id);
    return made;
  }

  /** A dispute of the order as it ends, written whole (its CHECKs hold): decided by the owner, or settled by the shop. */
  async function dispute(
    orderId: string,
    ends: { outcome: DisputeOutcome; refundItemIds?: string[]; against?: DisputeDecidedAgainst; badFaith?: boolean; at?: Date },
  ) {
    const { outcome, refundItemIds = [], against, badFaith = false, at = ago(HOUR) } = ends;
    const decided: Partial<Prisma.DisputeUncheckedCreateInput> = against
      ? { status: 'DECIDED', outcomeBy: 'OWNER', decidedAt: at, decidedAgainst: against, decisionReason: 'Décision écrite pour le test.', badFaith }
      : { status: 'RESOLVED', outcomeBy: 'SHOP' };
    return prisma().dispute.create({
      data: { orderId, reason: 'MISSING_BOOK', itemIds: refundItemIds.length > 0 ? refundItemIds : [randomUUID()], outcome, refundItemIds, openedAt: at, resolvedAt: at, ...decided } as Prisma.DisputeUncheckedCreateInput,
    });
  }

  async function cleanUp(extraUserIds: string[] = []) {
    const db = prisma();
    const ids = orderIds.splice(0);
    const disputes = await db.dispute.findMany({ where: { orderId: { in: ids } }, select: { id: true } });
    await db.notification.deleteMany({ where: { refType: 'Dispute', refId: { in: disputes.map((d) => d.id) } } });
    await db.dispute.deleteMany({ where: { orderId: { in: ids } } });
    await db.order.deleteMany({ where: { id: { in: ids } } });
    const stores = storeIds.splice(0);
    await db.auditEntry.deleteMany({ where: { OR: [{ subjectType: 'Order', subjectId: { in: ids } }, { subjectType: 'Store', subjectId: { in: stores } }] } });
    await cart.cleanUp([...ownerIds.splice(0), ...extraUserIds]);
  }

  return { ...cart, shop, admin, order, dispute, phone, cleanUp, orderIds };
}
