import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { OrderPayments } from '../src/orders/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'seller-orders-e2e-';

describe('/v1/seller/orders (story 07-06): « Vos colis », the shop’s paid orders and « Accepter »', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let payments: OrderPayments;
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    payments = app.get(OrderPayments);
  });

  afterAll(async () => {
    await world.cleanUp();
    await app.close();
  });

  /** An approved shop owned by a new seller, signed in. */
  async function sellerShop(label: string, name: string) {
    const owner = await world.reader(`owner-${label}`);
    await prisma.user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() } });
    const shop = await world.shop(name);
    // An owned approved shop was reviewed (CHECK Store_owned_approved_reviewed).
    await prisma.store.update({ where: { id: shop.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id } });
    return { owner, shop };
  }

  /** An order at `storeId` by a new reader named `name`: its ref and id, awaiting payment. */
  async function orderAt(storeId: string, label: string, titles: string[] = ['Les Impatientes']) {
    const reader = await world.reader(label);
    for (const title of titles) {
      const copy = await world.copy(storeId, 2, 4500, title);
      await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    }
    const ref = (await world.orderPickup(reader.cookie).expect(201)).body.ref as string;
    const { id } = await prisma.order.findUniqueOrThrow({ where: { ref }, select: { id: true } });
    return { ref, id, reader };
  }
  async function paidOrderAt(storeId: string, label: string, titles?: string[]) {
    const order = await orderAt(storeId, label, titles);
    expect((await payments.markPaid(order.id)).ok).toBe(true);
    return order;
  }
  const list = (cookie: string) => http().get('/v1/seller/orders').set('Cookie', cookie);
  const accept = (cookie: string, ref: string) => http().post(`/v1/seller/orders/${ref}/accept`).set('Cookie', cookie).send();

  it('paid, accepted, ready and handed over this week, in lanes', async () => {
    const { owner, shop } = await sellerShop('lanes', 'Page 237');
    const paid = await paidOrderAt(shop.id, 'paid', ['Petit Pays', 'Les Impatientes']);
    const accepted = await paidOrderAt(shop.id, 'accepted');
    await accept(owner.cookie, accepted.ref).expect(200);
    const pending = await orderAt(shop.id, 'pending');
    const expired = await orderAt(shop.id, 'expired');
    await prisma.order.update({ where: { id: expired.id }, data: { status: 'PAYMENT_EXPIRED' } });
    const cancelled = await orderAt(shop.id, 'cancelled');
    await prisma.order.update({ where: { id: cancelled.id }, data: { status: 'CANCELLED' } });
    // Story 09-01: « À remettre » (ready) and « Remis cette semaine » (handed over in the last 7 days, the latest first).
    const ready = await paidOrderAt(shop.id, 'ready');
    await prisma.order.update({ where: { id: ready.id }, data: { status: 'READY_FOR_HANDOVER', readyAt: new Date() } });
    const day = 86_400_000;
    const handed = [];
    for (const [label, ago] of [['handed-1', 1], ['handed-2', 2], ['handed-old', 8]] as const) {
      const order = await paidOrderAt(shop.id, label);
      await prisma.order.update({ where: { id: order.id }, data: { status: 'HANDED_OVER', handedOverAt: new Date(Date.now() - ago * day) } });
      handed.push(order);
    }

    const res = await list(owner.cookie).expect(200);
    expect(res.body.counts).toEqual({ toAccept: 1, toPrepare: 1, toHandOver: 1, handedOver: 2 });
    expect(res.body.toHandOver.map((row: { ref: string }) => row.ref)).toEqual([ready.ref]);
    expect(res.body.handedOver.map((row: { ref: string }) => row.ref)).toEqual([handed[0]!.ref, handed[1]!.ref]);
    expect(res.body.handedOver[0]).toMatchObject({ status: 'HANDED_OVER', handedOverAt: expect.any(String) });
    // The hours the lane title names come from the API (`ORDER_ACCEPT_HOURS`, 2 by default), never fixed in the page.
    expect(res.body.acceptHours).toBe(2);
    expect(res.body.toAccept).toEqual([
      {
        ref: paid.ref,
        status: 'PAID',
        itemCount: 2,
        titles: ['Les Impatientes', 'Petit Pays'],
        // Each title's language as ordered (story 15-15), in the same order.
        languages: ['fr', 'fr'],
        // The recipient of the fixture's pickup body, first name and initial only.
        buyer: 'Aïcha N.',
        district: null,
        payoutXaf: 9000,
        mode: 'CUSTOMER_PICKUP',
        handoverLabel: expect.any(String),
        // The half-day as data (story 16-04): the seller's page writes it in its own language.
        delay: null,
        pickupWindow: { day: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), weekday: expect.any(Number), from: expect.any(Number), to: expect.any(Number) },
        acceptBy: expect.any(String),
        acceptedAt: null,
        handedOverAt: null,
        // No reader's dispute on it (story 09-04): no « Litige » chip.
        disputeOpen: false,
      },
    ]);
    expect(res.body.toPrepare.map((row: { ref: string }) => row.ref)).toEqual([accepted.ref]);
    const refs = JSON.stringify(res.body);
    for (const hidden of [pending.ref, expired.ref, cancelled.ref, handed[2]!.ref]) expect(refs).not.toContain(hidden);
    // Nothing more of the buyer than the first name, an initial and a district.
    expect(refs).not.toMatch(/\+237|690123456|Rue de/);
    expect((await http().get('/v1/seller/orders/count').set('Cookie', owner.cookie).expect(200)).body).toEqual({ toAccept: 1, toPrepare: 1, toHandOver: 1, handedOver: 2 });
    // Nine orders, each with its own signed-up reader: 13 s alone, past the 20 s default in a full suite.
  }, 60_000);

  it('each row gives its titles’ languages as ordered, null when none (story 15-15, criteria 6 and 8)', async () => {
    const { owner, shop } = await sellerShop('language', 'Kiosque');
    const reader = await world.reader('language');
    const english = await world.copy(shop.id, 2, 6500, 'Deep Work', 'en');
    const unknown = await world.copy(shop.id, 2, 3000, 'Sans langue', null);
    for (const copy of [english, unknown]) await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    const ref = (await world.orderPickup(reader.cookie).expect(201)).body.ref as string;
    const { id } = await prisma.order.findUniqueOrThrow({ where: { ref }, select: { id: true } });
    expect((await payments.markPaid(id)).ok).toBe(true);
    await prisma.book.update({ where: { id: english.bookId }, data: { language: 'fr' } });
    const [row] = (await list(owner.cookie).expect(200)).body.toAccept;
    expect(row).toMatchObject({ titles: ['Deep Work', 'Sans langue'], languages: ['en', null] });
  });

  it('« À accepter » is sorted by the nearest deadline', async () => {
    const { owner, shop } = await sellerShop('sorted', 'Librairie des Peuples');
    const later = await orderAt(shop.id, 'later');
    const sooner = await orderAt(shop.id, 'sooner');
    expect((await payments.markPaid(later.id, new Date())).ok).toBe(true);
    expect((await payments.markPaid(sooner.id, new Date(Date.now() - 30 * 60_000))).ok).toBe(true);
    const res = await list(owner.cookie).expect(200);
    expect(res.body.toAccept.map((row: { ref: string }) => row.ref)).toEqual([sooner.ref, later.ref]);
  });

  it('another shop or a reader never sees or accepts', async () => {
    const a = await sellerShop('mine', 'Page 237 bis');
    const b = await sellerShop('other', 'Terre des Livres');
    const order = await paidOrderAt(a.shop.id, 'theirs');

    const other = await list(b.owner.cookie).expect(200);
    expect(JSON.stringify(other.body)).not.toContain(order.ref);
    expect(other.body.counts).toEqual({ toAccept: 0, toPrepare: 0, toHandOver: 0, handedOver: 0 });
    expect((await accept(b.owner.cookie, order.ref).expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');

    // The buyer themselves, a reader: not a seller.
    expect((await list(order.reader.cookie).expect(403)).body.error.code).toBe('FORBIDDEN');
    await accept(order.reader.cookie, order.ref).expect(403);
    await http().get('/v1/seller/orders/count').set('Cookie', order.reader.cookie).expect(403);
    // Signed out.
    await http().get('/v1/seller/orders').expect(401);
    await http().post(`/v1/seller/orders/${order.ref}/accept`).expect(401);
    // A shop id in the request is refused, never read.
    expect((await http().get(`/v1/seller/orders?storeId=${a.shop.id}`).set('Cookie', b.owner.cookie).expect(400)).body.error.code).toBe('VALIDATION_FAILED');

    expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { status: true, acceptedAt: true } })).toEqual({ status: 'PAID', acceptedAt: null });
    expect(await prisma.orderStatusHistory.count({ where: { orderId: order.id, to: 'ACCEPTED' } })).toBe(0);
  });

  it('an order not yet paid, or a malformed ref, is « introuvable » to its own shop', async () => {
    const { owner, shop } = await sellerShop('unpaid', 'Les Classiques');
    const pending = await orderAt(shop.id, 'unpaid-reader');
    expect((await accept(owner.cookie, pending.ref).expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');
    await accept(owner.cookie, 'BNH-0000').expect(404);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: pending.id }, select: { status: true } })).status).toBe('PENDING_PAYMENT');
  });

  it('a shop no longer approved sees nothing of its orders', async () => {
    const { owner, shop } = await sellerShop('suspended', 'Bouquinerie Mvog-Mbi');
    const order = await paidOrderAt(shop.id, 'suspended-reader');
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'CHANGES_REQUESTED' } });
    expect((await list(owner.cookie).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
    await accept(owner.cookie, order.ref).expect(403);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { status: true } })).status).toBe('PAID');
  });

  it('accept is idempotent with a history row', async () => {
    const { owner, shop } = await sellerShop('accept', 'Librairie Saint-Paul');
    const order = await paidOrderAt(shop.id, 'accept-reader');

    const first = await accept(owner.cookie, order.ref.toLowerCase()).expect(200);
    const second = await accept(owner.cookie, order.ref).expect(200);
    expect(first.body).toMatchObject({ ref: order.ref, status: 'ACCEPTED', acceptedAt: expect.any(String) });
    expect(second.body).toEqual(first.body);

    const history = await prisma.orderStatusHistory.findMany({ where: { orderId: order.id, to: 'ACCEPTED' }, select: { from: true, actorId: true } });
    expect(history).toEqual([{ from: 'PAID', actorId: owner.id }]);
    const res = await list(owner.cookie).expect(200);
    expect(res.body.counts).toEqual({ toAccept: 0, toPrepare: 1, toHandOver: 0, handedOver: 0 });
    expect(res.body.toPrepare[0]).toMatchObject({ ref: order.ref, status: 'ACCEPTED' });

    // Past « À préparer »: no longer acceptable.
    await prisma.order.update({ where: { id: order.id }, data: { status: 'READY_FOR_HANDOVER' } });
    expect((await accept(owner.cookie, order.ref).expect(409)).body.error.code).toBe('ORDER_NOT_ACCEPTABLE');
  });

  it('two « Accepter » at once: one history row', async () => {
    const { owner, shop } = await sellerShop('race', 'Librairie Cheikh Anta');
    const order = await paidOrderAt(shop.id, 'race-reader');
    const [x, y] = await Promise.all([accept(owner.cookie, order.ref), accept(owner.cookie, order.ref)]);
    expect([x.status, y.status]).toEqual([200, 200]);
    expect(await prisma.orderStatusHistory.count({ where: { orderId: order.id, to: 'ACCEPTED' } })).toBe(1);
  });
});
