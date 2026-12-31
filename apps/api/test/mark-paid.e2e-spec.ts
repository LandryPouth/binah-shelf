import type { INestApplication } from '@nestjs/common';
import { ModulesContainer } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { OrderPayments } from '../src/orders/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'mark-paid-e2e-';
const HOUR = 3_600_000;

describe('markPaid (story 07-06): the order side of a payment, all or nothing, idempotent', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let payments: OrderPayments;
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  let shop: { id: string };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    payments = app.get(OrderPayments);
    shop = await world.shop('Page 237');
  });

  afterAll(async () => {
    await world.cleanUp();
    await app.close();
  });

  /** A pending order of `lines` (copy id, quantity) at the shop: its id. */
  async function pendingOrder(label: string, lines: Array<[string, number]>): Promise<string> {
    const reader = await world.reader(label);
    for (const [id, quantity] of lines) await http().put(`/v1/cart/items/${id}`).set('Cookie', reader.cookie).send({ quantity }).expect(200);
    const res = await world.orderPickup(reader.cookie).expect(201);
    return (await prisma.order.findUniqueOrThrow({ where: { ref: res.body.ref }, select: { id: true } })).id;
  }
  const copyState = (id: string) => prisma.listing.findUniqueOrThrow({ where: { id }, select: { quantity: true, reservedQuantity: true } });

  it('twice: one sale per hold, one history row', async () => {
    const a = await world.copy(shop.id, 3, 6500, 'Les Impatientes');
    const b = await world.copy(shop.id, 2, 7500, 'Petit Pays');
    const orderId = await pendingOrder('twice', [
      [a.id, 1],
      [b.id, 2],
    ]);
    const now = new Date();

    const first = await payments.markPaid(orderId, now);
    const second = await payments.markPaid(orderId, new Date(now.getTime() + 60_000));
    expect(first).toMatchObject({ ok: true, status: 'PAID' });
    expect(second).toEqual(first);

    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true, paidAt: true, acceptBy: true, commissionRateBps: true, providerFeeBps: true, buyerFeeXaf: true, shopFeeXaf: true, totalXaf: true, acceptedAt: true } });
    expect(order).toEqual({ status: 'PAID', paidAt: now, acceptBy: new Date(now.getTime() + 2 * HOUR), acceptedAt: null,
      // Story 08-03: kept at the order's creation (13 % of 21 500 F), the payment moves none of them.
      commissionRateBps: 1000, providerFeeBps: 300, buyerFeeXaf: 2795, shopFeeXaf: 0, totalXaf: 24_295 });
    // Each copy's on-hand and held counts dropped once.
    expect(await copyState(a.id)).toEqual({ quantity: 2, reservedQuantity: 0 });
    expect(await copyState(b.id)).toEqual({ quantity: 0, reservedQuantity: 0 });
    const holds = await prisma.stockReservation.findMany({ where: { holderRef: orderId }, select: { id: true, status: true } });
    expect(holds.map((h) => h.status)).toEqual(['CONVERTED', 'CONVERTED']);
    for (const hold of holds) expect(await prisma.stockMovement.count({ where: { reservationId: hold.id, type: 'SALE' } })).toBe(1);
    const history = await prisma.orderStatusHistory.findMany({ where: { orderId, to: 'PAID' }, select: { from: true, actorId: true, at: true } });
    expect(history).toEqual([{ from: 'PENDING_PAYMENT', actorId: null, at: now }]);

    // Story 09-01: a late repeat of the payment once the books are handed over still answers paid, nothing new.
    await prisma.order.update({ where: { id: orderId }, data: { status: 'HANDED_OVER' } });
    expect(await payments.markPaid(orderId)).toMatchObject({ ok: true, status: 'HANDED_OVER', paidAt: now });
    expect(await prisma.orderStatusHistory.count({ where: { orderId, to: 'PAID' } })).toBe(1);
  });

  it('expired hold: nothing changes', async () => {
    const a = await world.copy(shop.id, 2, 5000, 'Silence du chœur');
    const b = await world.copy(shop.id, 2, 5000, 'La Saison des ombres');
    const orderId = await pendingOrder('expired', [
      [a.id, 1],
      [b.id, 1],
    ]);
    // One hold of the two is past its time: the whole payment is refused, the other hold untouched.
    const [late] = await prisma.stockReservation.findMany({ where: { holderRef: orderId }, orderBy: { listingId: 'desc' }, take: 1 });
    await prisma.stockReservation.update({ where: { id: late!.id }, data: { createdAt: new Date(Date.now() - 3_600_000), expiresAt: new Date(Date.now() - 60_000) } });
    // (moved back in time whole: CHECK StockReservation_expires_after_creation)
    const before = { a: await copyState(a.id), b: await copyState(b.id) };

    expect(await payments.markPaid(orderId)).toEqual({ ok: false, reason: 'EXPIRED' });

    expect(await prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true, paidAt: true, acceptBy: true, commissionRateBps: true } })).toEqual({
      status: 'PENDING_PAYMENT',
      paidAt: null,
      acceptBy: null,
      // Story 08-03: written at the order's creation, not by a payment.
      commissionRateBps: 1000,
    });
    expect({ a: await copyState(a.id), b: await copyState(b.id) }).toEqual(before);
    expect((await prisma.stockReservation.findMany({ where: { holderRef: orderId }, select: { status: true } })).map((h) => h.status)).toEqual(['ACTIVE', 'ACTIVE']);
    expect(await prisma.stockMovement.count({ where: { listingId: { in: [a.id, b.id] }, type: 'SALE' } })).toBe(0);
    expect(await prisma.orderStatusHistory.count({ where: { orderId, to: 'PAID' } })).toBe(0);
  });

  it('a shop suspended after the order was placed: not paid, nothing sold (story 10-03)', async () => {
    const suspended = await world.shop('Feuillets suspendus');
    const a = await world.copy(suspended.id, 2, 5500, 'Trois prétendants, un mari');
    const orderId = await pendingOrder('suspended', [[a.id, 1]]);
    await prisma.store.update({ where: { id: suspended.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
    const before = await copyState(a.id);

    expect(await payments.markPaid(orderId)).toEqual({ ok: false, reason: 'SHOP_SUSPENDED' });

    expect(await prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true, paidAt: true } })).toEqual({ status: 'PENDING_PAYMENT', paidAt: null });
    expect(await copyState(a.id)).toEqual(before);
    expect(await prisma.stockMovement.count({ where: { listingId: a.id, type: 'SALE' } })).toBe(0);
    expect(await prisma.orderStatusHistory.count({ where: { orderId, to: 'PAID' } })).toBe(0);
  });

  it('an ended order, an unknown id or a malformed one is not paid', async () => {
    const a = await world.copy(shop.id, 1, 4000, 'Ville cruelle');
    const orderId = await pendingOrder('ended', [[a.id, 1]]);
    await prisma.order.update({ where: { id: orderId }, data: { status: 'CANCELLED' } });
    expect(await payments.markPaid(orderId)).toEqual({ ok: false, reason: 'CANCELLED' });
    expect(await payments.markPaid('00000000-0000-4000-8000-000000000000')).toEqual({ ok: false, reason: 'NOT_FOUND' });
    expect(await payments.markPaid('BNH-1212-0001')).toEqual({ ok: false, reason: 'NOT_FOUND' });
    expect(await copyState(a.id)).toEqual({ quantity: 1, reservedQuantity: 1 });
  });

  it('two payments at once: one sale per hold, one PAID row', async () => {
    const a = await world.copy(shop.id, 2, 6000, 'Le Vieux Nègre et la médaille');
    const orderId = await pendingOrder('race', [[a.id, 2]]);
    const [x, y] = await Promise.all([payments.markPaid(orderId), payments.markPaid(orderId)]);
    expect(x.ok && y.ok).toBe(true);
    expect(await copyState(a.id)).toEqual({ quantity: 0, reservedQuantity: 0 });
    expect(await prisma.stockMovement.count({ where: { listingId: a.id, type: 'SALE' } })).toBe(1);
    expect(await prisma.orderStatusHistory.count({ where: { orderId, to: 'PAID' } })).toBe(1);
  });

  it('a payment alongside a cart holding the reverse pair: never a deadlock (review P2)', async () => {
    // The order holds copy A (book X) and copy B (book Y), A < B. A cart's `reserve` locks B and C
    // (another copy of book X), then its stock summary, book X's key included. The cart's transaction
    // is played by hand so the order of events is fixed: it locks B and C, the payment starts, then
    // the cart asks for X's key. Locked hold by hold, the payment had taken A and X's key and waited on
    // B: Postgres broke the cycle (40P01). Locked up front, it waits on B before any key.
    const one = await world.copy(shop.id, 3, 5000, 'Croisé X');
    const two = await world.copy(shop.id, 3, 5000, 'Croisé Y');
    const [a, b] = one.id < two.id ? [one, two] : [two, one];
    // A, the lower id, has two copies: this order's and the other reader's below.
    await prisma.listing.update({ where: { id: a.id }, data: { quantity: 2 } });
    const editionOfA = (await prisma.listing.findUniqueOrThrow({ where: { id: a.id }, select: { editionId: true } })).editionId;
    const c = await prisma.listing.create({ data: { bookId: a.bookId, editionId: editionOfA, storeId: shop.id, priceXaf: 5000, condition: 'GOOD', quantity: 3 } });
    const orderId = await pendingOrder('cross', [
      [a.id, 1],
      [b.id, 1],
    ]);
    // Another reader's hold takes A's last copy and is past its time: the payment's expiry of it
    // makes A available again, so the stock summary takes book X's key (it does only when a copy's
    // availability changes; a sale lowers on-hand and held together and changes nothing).
    const other = await pendingOrder('cross-other', [[a.id, 1]]);
    await prisma.stockReservation.updateMany({ where: { holderRef: other }, data: { createdAt: new Date(Date.now() - 3_600_000), expiresAt: new Date(Date.now() - 60_000) } });

    let paying: Promise<unknown> | undefined;
    await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Listing" WHERE "id" = ANY(${[b.id, c.id]}::uuid[]) ORDER BY "id" FOR UPDATE`;
        paying = payments.markPaid(orderId);
        // Long enough for the payment to take whatever it takes before it waits on B.
        await new Promise((resolve) => setTimeout(resolve, 400));
        await tx.$executeRaw`SELECT public.binah_lock_book_stock(${[b.id, c.id]}::uuid[])`;
      },
      { timeout: 15_000 },
    );
    expect(await paying).toMatchObject({ ok: true, status: 'PAID' });
    // A: one sold, the other reader's copy given back; B: one sold.
    expect(await copyState(a.id)).toEqual({ quantity: 1, reservedQuantity: 0 });
    expect(await copyState(b.id)).toEqual({ quantity: 2, reservedQuantity: 0 });
  });

  it('no controller reaches OrderPayments, directly or through any service it holds (rule A4, review P3)', () => {
    // Walks the live instance graph from every controller of the app: what a controller holds, what
    // those services hold, and so on. A route that could mark paid would have to hold OrderPayments.
    const controllers = [...app.get(ModulesContainer).values()].flatMap((module) => [...module.controllers.values()].map((wrapper) => wrapper.instance as object));
    expect(controllers.length).toBeGreaterThan(5);
    const seen = new Set<object>();
    const paths: string[] = [];
    const walk = (node: unknown, path: string, depth: number): void => {
      if (!node || typeof node !== 'object' || seen.has(node) || depth > 8) return;
      seen.add(node);
      if (node instanceof OrderPayments) paths.push(path);
      // Services only: their own fields (injected dependencies), not data, arrays or framework internals.
      if (node === prisma || node.constructor === Object || Array.isArray(node) || node instanceof Map || node instanceof Set) return;
      for (const [key, value] of Object.entries(node)) walk(value, `${path}.${key}`, depth + 1);
    };
    for (const controller of controllers) {
      seen.clear();
      walk(controller, controller.constructor.name, 0);
    }
    expect(paths).toEqual([]);
    // The walk does find it when a service holds it, as a webhook controller of epic 08 will.
    class Probe {
      constructor(readonly holder: { payments: OrderPayments }) {}
    }
    class Holder {
      constructor(readonly payments: OrderPayments) {}
    }
    seen.clear();
    walk(new Probe(new Holder(payments)), 'probe', 0);
    expect(paths).toEqual(['probe.holder.payments']);
  });

  it('no HTTP route marks an order paid (rule A4)', async () => {
    const a = await world.copy(shop.id, 1, 4000, 'Mission terminée');
    const reader = await world.reader('route');
    await http().put(`/v1/cart/items/${a.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    const { ref } = (await world.orderPickup(reader.cookie).expect(201)).body as { ref: string };
    for (const path of [`/v1/orders/${ref}/pay`, `/v1/orders/${ref}/paid`, `/v1/orders/${ref}/mark-paid`, `/v1/seller/orders/${ref}/paid`]) {
      expect((await http().post(path).set('Cookie', reader.cookie).send({})).status).toBe(404);
    }
    expect((await prisma.order.findUniqueOrThrow({ where: { ref }, select: { status: true } })).status).toBe('PENDING_PAYMENT');
  });
});
