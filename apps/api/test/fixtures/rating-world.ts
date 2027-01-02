import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import { cartWorld } from './cart-world.js';

/*
 * What the rating tests share (story 18-04): shops with an owner, and orders written straight in the
 * state a rating needs, `handedOverAt` set to the instant the test wants. Rows only a test moves in
 * time; the routes under test are the real ones.
 */

const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export type OrderState = {
  status?: 'PENDING_PAYMENT' | 'PAID' | 'ACCEPTED' | 'READY_FOR_HANDOVER' | 'HANDED_OVER';
  /** How long ago it was handed over (a handed-over order only). */
  ago?: number;
};

export function ratingWorld(prefix: string, app: () => INestApplication, prisma: () => PrismaService) {
  const cart = cartWorld(prefix, app, prisma);
  const orderIds: string[] = [];
  const storeIds: string[] = [];

  /** A shop with its owner, a confirmed seller. */
  async function sellerShop(label: string, name = 'Page 237') {
    const owner = await cart.reader(`owner-${label}`);
    await prisma().user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() } });
    const shop = await cart.shop(`${name} ${label}`);
    await prisma().store.update({ where: { id: shop.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id } });
    storeIds.push(shop.id);
    return { owner, shop };
  }

  /** An order of one book by `buyerId` at `storeId`: handed over an hour ago unless said otherwise. */
  async function order(storeId: string, buyerId: string, { status = 'HANDED_OVER', ago = HOUR }: OrderState = {}) {
    const at = new Date(Date.now() - ago);
    const handed = status === 'HANDED_OVER';
    const paid = status !== 'PENDING_PAYMENT';
    const row = await prisma().order.create({
      data: {
        ref: `BNH-${String(randomInt(10_000)).padStart(4, '0')}-${String(randomInt(10_000)).padStart(4, '0')}`,
        buyerId,
        storeId,
        status,
        mode: 'CUSTOMER_PICKUP',
        booksXaf: 4500,
        totalXaf: 4500,
        commissionRateBps: 1000,
        providerFeeBps: 0,
        buyerShareBps: 0,
        buyerFeeXaf: 0,
        shopFeeXaf: 450,
        holdExpiresAt: at,
        idempotencyKey: randomUUID(),
        paidAt: paid ? new Date(at.getTime() - 3 * HOUR) : null,
        acceptedAt: handed || status === 'ACCEPTED' || status === 'READY_FOR_HANDOVER' ? new Date(at.getTime() - 2 * HOUR) : null,
        readyAt: handed || status === 'READY_FOR_HANDOVER' ? new Date(at.getTime() - HOUR) : null,
        handedOverAt: handed ? at : null,
        items: {
          create: [{ quantity: 1, unitPriceXaf: 4500, title: 'Les Impatientes', author: 'Djaïli Amadou Amal', condition: 'VERY_GOOD', storeName: 'Page 237', storeDistrict: 'Bastos' }],
        },
      },
      select: { id: true, ref: true, handedOverAt: true, items: { select: { id: true } } },
    });
    orderIds.push(row.id);
    return { id: row.id, ref: row.ref, handedOverAt: row.handedOverAt, itemIds: row.items.map((item) => item.id) };
  }

  async function cleanUp(deletedIds: string[] = []) {
    const db = prisma();
    const disputes = await db.dispute.findMany({ where: { orderId: { in: orderIds } }, select: { id: true } });
    await db.notification.deleteMany({ where: { refType: 'Dispute', refId: { in: disputes.map((d) => d.id) } } });
    await db.dispute.deleteMany({ where: { orderId: { in: orderIds } } });
    await db.rating.deleteMany({ where: { orderId: { in: orderIds } } });
    await db.auditEntry.deleteMany({ where: { subjectId: { in: [...storeIds, ...orderIds] } } });
    await cart.cleanUp(deletedIds);
  }

  return { ...cart, sellerShop, order, cleanUp };
}
