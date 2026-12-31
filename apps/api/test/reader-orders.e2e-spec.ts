import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ORDER_EXPIRY_SWEEP_JOB, OrderExpiry } from '../src/orders/public/index.js';
import { serviceFees } from '../src/pricing/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'reader-orders-e2e-';
const MINUTE = 60_000;
const TEN_YEARS = 10 * 365 * 24 * 60;

/** The rates of an order written straight in the table: the suite's (10 % + 3 %, on the reader). */
const RATES = { commissionRateBps: 1000, providerFeeBps: 300, buyerShareBps: 10_000 };

describe('« Mes commandes » (story 07-05): the reader’s orders, their expiry, cancel and back to the cart', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let expiry: OrderExpiry;
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  let shop: { id: string; slug: string };
  let otherShop: { id: string; slug: string };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    expiry = app.get(OrderExpiry);
    shop = await world.shop('Page 237');
    otherShop = await world.shop('Feuillets', 'Akwa');
  });

  afterAll(async () => {
    await world.cleanUp();
    await app.close();
  });

  async function fill(cookie: string, lines: Array<[string, number]>) {
    for (const [id, quantity] of lines) await http().put(`/v1/cart/items/${id}`).set('Cookie', cookie).send({ quantity }).expect(200);
  }
  /** An order of `lines` placed through the API (pickup), answered as `POST /v1/orders` answers it. */
  async function placed(cookie: string, lines: Array<[string, number]>) {
    await fill(cookie, lines);
    return (await world.orderPickup(cookie).expect(201)).body as { ref: string };
  }
  const rowOf = (ref: string) => prisma.order.findUniqueOrThrow({ where: { ref }, include: { history: { orderBy: { at: 'asc' } } } });
  const available = async (listingId: string) => {
    const copy = await prisma.listing.findUniqueOrThrow({ where: { id: listingId }, select: { quantity: true, reservedQuantity: true } });
    return copy.quantity - copy.reservedQuantity;
  };
  /** Moves an order and its holds `minutes` into the past: its 15 minutes are over, nothing has noticed. */
  async function overdue(ref: string, minutes = 16) {
    const row = await rowOf(ref);
    const shift = (date: Date) => new Date(date.getTime() - minutes * MINUTE);
    await prisma.order.update({ where: { id: row.id }, data: { createdAt: shift(row.createdAt), holdExpiresAt: shift(row.holdExpiresAt) } });
    const holds = await prisma.stockReservation.findMany({ where: { holderRef: row.id } });
    for (const hold of holds) await prisma.stockReservation.update({ where: { id: hold.id }, data: { createdAt: shift(hold.createdAt), expiresAt: shift(hold.expiresAt) } });
    return row.id;
  }
  /** An order written straight in the table (a reader may not hold more than 3 unpaid ones through the API). */
  async function stored(buyerId: string, status: 'PENDING_PAYMENT' | 'PAID' | 'ACCEPTED' | 'CANCELLED' | 'PAYMENT_EXPIRED', createdAt: Date, title = 'Ville cruelle') {
    const ref = `BNH-99${String(Math.floor(Math.random() * 100)).padStart(2, '0')}-${String(Math.floor(Math.random() * 10_000)).padStart(4, '0')}`;
    return prisma.order.create({
      data: {
        ref,
        buyerId,
        storeId: shop.id,
        status,
        mode: 'CUSTOMER_PICKUP',
        booksXaf: 4300,
        deliveryFeeXaf: 0,
        ...RATES,
        ...serviceFees({ booksXaf: 4300, rates: RATES }),
        totalXaf: 4859,
        holdExpiresAt: new Date(createdAt.getTime() + 15 * MINUTE),
        idempotencyKey: randomUUID(),
        createdAt,
        items: { create: [{ quantity: 1, unitPriceXaf: 4300, title, author: 'Mongo Beti', condition: 'GOOD', storeName: 'Page 237', storeDistrict: 'Bastos' }] },
        history: { create: { from: null, to: 'PENDING_PAYMENT', at: createdAt } },
      },
    });
  }

  it('reader sees only their orders: their 3, newest first, never another reader’s; B reading A’s order is 404', async () => {
    const a = await world.reader('own-a');
    const b = await world.reader('own-b');
    const t0 = Date.now() - 3 * 24 * 60 * MINUTE;
    const first = await stored(a.id, 'PAID', new Date(t0), 'Ville cruelle');
    const second = await stored(a.id, 'CANCELLED', new Date(t0 + MINUTE), 'Mission terminée');
    const third = await stored(a.id, 'ACCEPTED', new Date(t0 + 2 * MINUTE), 'Le Pauvre Christ de Bomba');
    const theirs = await stored(b.id, 'PAID', new Date(t0 + 3 * MINUTE));

    const res = await http().get('/v1/orders').set('Cookie', a.cookie).expect(200);
    expect(res.body.items.map((o: { ref: string }) => o.ref)).toEqual([third.ref, second.ref, first.ref]);
    expect(res.body.items[0]).toMatchObject({
      ref: third.ref,
      status: 'ACCEPTED',
      mode: 'CUSTOMER_PICKUP',
      store: { slug: shop.slug, name: 'Page 237' },
      titles: ['Le Pauvre Christ de Bomba'],
      covers: [{ title: 'Le Pauvre Christ de Bomba', author: 'Mongo Beti', photoUrl: null }],
      count: 1,
      totalXaf: 4859,
    });
    expect(res.body.nextCursor).toBeNull();
    expect(res.body.counts).toEqual({ all: 3, active: 2, received: 0 });
    expect(new Date(res.body.since).getTime()).toBe(t0);
    expect(JSON.stringify(res.body)).not.toContain(theirs.ref);

    await http().get(`/v1/orders/${first.ref}`).set('Cookie', b.cookie).expect(404);
    await http().post(`/v1/orders/${first.ref}/cancel`).set('Cookie', b.cookie).expect(404);
    await http().post(`/v1/orders/${second.ref}/back-to-cart`).set('Cookie', b.cookie).expect(404);
    await http().get('/v1/orders').expect(401);
    await http().get(`/v1/orders?userId=${b.id}`).set('Cookie', a.cookie).expect(400);
    await http().get('/v1/orders?status=litige').set('Cookie', a.cookie).expect(400);
  });

  it('expires on read: past its 15 minutes, read with no sweep run, the order is PAYMENT_EXPIRED with one history row and its copies are available again', async () => {
    const copy = await world.copy(shop.id, 2, 6000, 'Les Impatientes');
    const reader = await world.reader('expire-read');
    const { ref } = await placed(reader.cookie, [[copy.id, 2]]);
    expect(await available(copy.id)).toBe(0);
    const id = await overdue(ref);

    const read = await http().get(`/v1/orders/${ref}`).set('Cookie', reader.cookie).expect(200);
    expect(read.body.status).toBe('PAYMENT_EXPIRED');
    expect(read.body.history.map((h: { from: string | null; to: string }) => [h.from, h.to])).toEqual([
      [null, 'PENDING_PAYMENT'],
      ['PENDING_PAYMENT', 'PAYMENT_EXPIRED'],
    ]);
    expect(await available(copy.id)).toBe(2);
    expect(await prisma.stockReservation.count({ where: { holderRef: id, status: 'ACTIVE' } })).toBe(0);
    // Read again, and listed: still one expiry row.
    await http().get(`/v1/orders/${ref}`).set('Cookie', reader.cookie).expect(200);
    await http().get('/v1/orders').set('Cookie', reader.cookie).expect(200);
    expect((await rowOf(ref)).history.filter((h) => h.to === 'PAYMENT_EXPIRED')).toHaveLength(1);
  });

  it('the list expires too: an overdue order is listed PAYMENT_EXPIRED, never as payable', async () => {
    const copy = await world.copy(shop.id, 1, 3500, 'Une vie de boy');
    const reader = await world.reader('expire-list');
    const { ref } = await placed(reader.cookie, [[copy.id, 1]]);
    await overdue(ref);
    const list = await http().get('/v1/orders?status=active').set('Cookie', reader.cookie).expect(200);
    expect(list.body.items).toEqual([]);
    expect(list.body.counts).toEqual({ all: 1, active: 0, received: 0 });
    expect((await rowOf(ref)).status).toBe('PAYMENT_EXPIRED');
    expect(await available(copy.id)).toBe(1);
  });

  it('expires by sweep: nobody reads it, the sweep at 10:16 expires it the same way; the sweep and a read never write two rows', async () => {
    const copy = await world.copy(shop.id, 3, 4000, 'Walaande');
    const reader = await world.reader('expire-sweep');
    const { ref } = await placed(reader.cookie, [[copy.id, 3]]);
    // Ten years back, and the sweep run as of that time: no other test's overdue order (minutes
    // old) is due then, so the count is this order's alone.
    const id = await overdue(ref, TEN_YEARS);
    const asOf = (await rowOf(ref)).holdExpiresAt;
    // A run killed mid-test could have left older ones: cleared first, this order not yet due.
    await expiry.expireOverdue(new Date(asOf.getTime() - 1));

    const [swept] = await Promise.all([expiry.expireOverdue(asOf), http().get(`/v1/orders/${ref}`).set('Cookie', reader.cookie).expect(200)]);
    // Whoever is first expires it: the sweep counts it, or the read did and the sweep counts nothing.
    expect([0, 1]).toContain(swept);
    const row = await rowOf(ref);
    expect(row.status).toBe('PAYMENT_EXPIRED');
    expect(row.history.filter((h) => h.to === 'PAYMENT_EXPIRED').map((h) => h.actorId)).toEqual([null]);
    expect(await available(copy.id)).toBe(3);
    expect(await prisma.stockReservation.count({ where: { holderRef: id, status: 'ACTIVE' } })).toBe(0);

    // Alone: another overdue order, no read at all.
    const copy2 = await world.copy(shop.id, 1, 4000, 'Mistiriijo');
    const { ref: ref2 } = await placed(reader.cookie, [[copy2.id, 1]]);
    await overdue(ref2, TEN_YEARS);
    expect(await expiry.expireOverdue((await rowOf(ref2)).holdExpiresAt)).toBe(1);
    expect((await rowOf(ref2)).status).toBe('PAYMENT_EXPIRED');
    expect(await available(copy2.id)).toBe(1);
    // An order still within its 15 minutes is left alone.
    const copy3 = await world.copy(shop.id, 1, 4000, 'Petit Pays');
    const { ref: ref3 } = await placed(reader.cookie, [[copy3.id, 1]]);
    await expiry.expireOverdue(new Date());
    expect((await rowOf(ref3)).status).toBe('PENDING_PAYMENT');
  });

  it('the sweep is registered every minute as ORDER_EXPIRY_SWEEP_JOB', () => {
    expect(app.get(SchedulerRegistry).getCronJob(ORDER_EXPIRY_SWEEP_JOB)).toBeDefined();
  });

  it('cancel releases holds once: twice is CANCELLED once, its holds RELEASED, the copies available; a paid order is 409 ORDER_NOT_CANCELLABLE', async () => {
    const copy = await world.copy(shop.id, 2, 5000, 'Munyal');
    const reader = await world.reader('cancel');
    const { ref } = await placed(reader.cookie, [[copy.id, 2]]);
    const id = (await rowOf(ref)).id;

    const [one, two] = await Promise.all([
      http().post(`/v1/orders/${ref}/cancel`).set('Cookie', reader.cookie),
      http().post(`/v1/orders/${ref.toLowerCase()}/cancel`).set('Cookie', reader.cookie),
    ]);
    expect([one.status, two.status]).toEqual([200, 200]);
    expect(one.body.status).toBe('CANCELLED');
    expect(two.body.status).toBe('CANCELLED');
    const row = await rowOf(ref);
    expect(row.history.filter((h) => h.to === 'CANCELLED').map((h) => h.actorId)).toEqual([reader.id]);
    const holds = await prisma.stockReservation.findMany({ where: { holderRef: id } });
    expect(holds.map((h) => h.status)).toEqual(['RELEASED']);
    expect(await available(copy.id)).toBe(2);
    await http().post(`/v1/orders/${ref}/cancel`).set('Cookie', reader.cookie).expect(200);

    const paid = await stored(reader.id, 'PAID', new Date());
    const refused = await http().post(`/v1/orders/${paid.ref}/cancel`).set('Cookie', reader.cookie).expect(409);
    expect(refused.body.error.code).toBe('ORDER_NOT_CANCELLABLE');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: paid.id } })).status).toBe('PAID');
  });

  it('cancel of an order past its 15 minutes: it expires instead (409 ORDER_NOT_CANCELLABLE), its copies back on the shelf', async () => {
    const copy = await world.copy(shop.id, 1, 5000, 'Les Soleils des indépendances');
    const reader = await world.reader('cancel-late');
    const { ref } = await placed(reader.cookie, [[copy.id, 1]]);
    await overdue(ref);
    const res = await http().post(`/v1/orders/${ref}/cancel`).set('Cookie', reader.cookie).expect(409);
    expect(res.body.error.code).toBe('ORDER_NOT_CANCELLABLE');
    expect((await rowOf(ref)).status).toBe('PAYMENT_EXPIRED');
    expect(await available(copy.id)).toBe(1);
  });

  it('back to cart keeps what is available: an expired order of 2 copies, one sold since, puts the other in the empty cart and names the sold one', async () => {
    const kept = await world.copy(shop.id, 1, 6000, 'Les Impatientes');
    const sold = await world.copy(shop.id, 1, 7500, 'Petit Pays');
    const reader = await world.reader('back');
    const { ref } = await placed(reader.cookie, [
      [kept.id, 1],
      [sold.id, 1],
    ]);
    await overdue(ref);
    await http().get(`/v1/orders/${ref}`).set('Cookie', reader.cookie).expect(200);
    // Sold elsewhere since: none left.
    await prisma.listing.update({ where: { id: sold.id }, data: { quantity: 0 } });

    // A pending order cannot go back: its books are still held for it.
    const pendingCopy = await world.copy(shop.id, 1, 3000, 'Ville cruelle');
    const pending = await placed(reader.cookie, [[pendingCopy.id, 1]]);
    const notYet = await http().post(`/v1/orders/${pending.ref}/back-to-cart`).set('Cookie', reader.cookie).expect(409);
    expect(notYet.body.error.code).toBe('ORDER_NOT_RESTORABLE');

    const res = await http().post(`/v1/orders/${ref}/back-to-cart`).set('Cookie', reader.cookie).expect(200);
    expect(res.body).toEqual({ added: [{ listingId: kept.id, quantity: 1 }], unavailable: [{ listingId: sold.id, title: 'Petit Pays', language: 'fr' }] });
    const cart = (await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body;
    expect(cart.items.map((line: { copy: { listingId: string }; quantity: number }) => [line.copy.listingId, line.quantity])).toEqual([[kept.id, 1]]);
    // Twice: the line is already there, nothing doubles.
    await http().post(`/v1/orders/${ref}/back-to-cart`).set('Cookie', reader.cookie).expect(200);
    const again = (await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body;
    expect(again.items.map((line: { quantity: number }) => line.quantity)).toEqual([1]);
  });

  it('back to cart names a copy deleted since the order by its title: one deleted, one kept; then all deleted, every title named', async () => {
    const kept = await world.copy(shop.id, 1, 6000, 'Une si longue lettre');
    const gone = await world.copy(shop.id, 1, 5000, 'Le Vieux Nègre et la Médaille');
    const reader = await world.reader('back-deleted');
    const { ref } = await placed(reader.cookie, [
      [kept.id, 1],
      [gone.id, 1],
    ]);
    await http().post(`/v1/orders/${ref}/cancel`).set('Cookie', reader.cookie).expect(200);
    // The shop deleted the copy: the order line keeps its snapshot, its copy link is set to null.
    await prisma.listing.delete({ where: { id: gone.id } });

    const res = await http().post(`/v1/orders/${ref}/back-to-cart`).set('Cookie', reader.cookie).expect(200);
    expect(res.body).toEqual({ added: [{ listingId: kept.id, quantity: 1 }], unavailable: [{ listingId: null, title: 'Le Vieux Nègre et la Médaille', language: 'fr' }] });

    // An order whose every copy is gone: nothing added, and still each title named.
    const stale = await stored(reader.id, 'CANCELLED', new Date(Date.now() - 60 * MINUTE), 'Les Bouts de bois de Dieu');
    const none = await http().post(`/v1/orders/${stale.ref}/back-to-cart`).set('Cookie', reader.cookie).expect(200);
    expect(none.body).toEqual({ added: [], unavailable: [{ listingId: null, title: 'Les Bouts de bois de Dieu', language: null }] });
  });

  it('« Mes commandes » and « Remettre au panier » give each title’s language as ordered, in the titles’ order; an order from before has none (story 15-15, criteria 6 and 8)', async () => {
    const english = await world.copy(shop.id, 1, 6500, 'Deep Work', 'en');
    const unknown = await world.copy(shop.id, 1, 3000, 'Sans langue', null);
    const reader = await world.reader('language');
    const { ref } = await placed(reader.cookie, [
      [english.id, 1],
      [unknown.id, 1],
    ]);
    const old = await stored(reader.id, 'PAID', new Date(Date.now() - 60 * MINUTE), 'Ville cruelle');
    await prisma.book.update({ where: { id: english.bookId }, data: { language: 'fr' } });
    const rows = (await http().get('/v1/orders').set('Cookie', reader.cookie).expect(200)).body.items;
    expect(rows.map((row: { ref: string; titles: string[]; languages: (string | null)[] }) => [row.ref, row.titles, row.languages])).toEqual([
      [ref, ['Deep Work', 'Sans langue'], ['en', null]],
      [old.ref, ['Ville cruelle'], [null]],
    ]);
    await overdue(ref);
    await http().get(`/v1/orders/${ref}`).set('Cookie', reader.cookie).expect(200);
    await prisma.listing.update({ where: { id: english.id }, data: { quantity: 0 } });
    const back = (await http().post(`/v1/orders/${ref}/back-to-cart`).set('Cookie', reader.cookie).expect(200)).body;
    expect(back.unavailable).toEqual([{ listingId: english.id, title: 'Deep Work', language: 'en' }]);
  });

  it('back to cart over another shop’s cart is 409 CART_OTHER_SHOP, the cart untouched', async () => {
    const mine = await world.copy(shop.id, 1, 6000, 'Trois prétendants, un mari');
    const theirs = await world.copy(otherShop.id, 1, 2000, 'L’Enfant noir');
    const reader = await world.reader('back-other');
    const { ref } = await placed(reader.cookie, [[mine.id, 1]]);
    await http().post(`/v1/orders/${ref}/cancel`).set('Cookie', reader.cookie).expect(200);
    await fill(reader.cookie, [[theirs.id, 1]]);
    const res = await http().post(`/v1/orders/${ref}/back-to-cart`).set('Cookie', reader.cookie).expect(409);
    expect(res.body.error.code).toBe('CART_OTHER_SHOP');
    const cart = (await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body;
    expect(cart.items.map((line: { copy: { listingId: string } }) => line.copy.listingId)).toEqual([theirs.id]);
  });

  it('cursor pages: 25 orders come in pages of 20 then 5, no repeat, and the tabs count right', async () => {
    const reader = await world.reader('pages');
    const t0 = Date.now() - 30 * 24 * 60 * MINUTE;
    const refs: string[] = [];
    // Two orders of the same instant: the id breaks the tie, none skipped nor repeated.
    for (let i = 0; i < 25; i++) refs.push((await stored(reader.id, i % 5 === 0 ? 'CANCELLED' : 'PAID', new Date(t0 + Math.floor(i / 2) * MINUTE))).ref);

    const first = await http().get('/v1/orders?status=all').set('Cookie', reader.cookie).expect(200);
    expect(first.body.items).toHaveLength(20);
    expect(first.body.nextCursor).toEqual(expect.any(String));
    const second = await http().get(`/v1/orders?status=all&cursor=${first.body.nextCursor}`).set('Cookie', reader.cookie).expect(200);
    expect(second.body.items).toHaveLength(5);
    expect(second.body.nextCursor).toBeNull();
    const seen = [...first.body.items, ...second.body.items].map((o: { ref: string }) => o.ref);
    expect(new Set(seen).size).toBe(25);
    expect(seen.sort()).toEqual([...refs].sort());
    const times = [...first.body.items, ...second.body.items].map((o: { createdAt: string }) => new Date(o.createdAt).getTime());
    expect(times).toEqual([...times].sort((x, y) => y - x));
    expect(first.body.counts).toEqual({ all: 25, active: 20, received: 0 });
    const active = await http().get('/v1/orders?status=active').set('Cookie', reader.cookie).expect(200);
    expect(active.body.items).toHaveLength(20);
    expect(active.body.items.every((o: { status: string }) => o.status === 'PAID')).toBe(true);
    expect((await http().get('/v1/orders?status=received').set('Cookie', reader.cookie).expect(200)).body.items).toEqual([]);
    await http().get('/v1/orders?cursor=not-a-cursor').set('Cookie', reader.cookie).expect(400);
  });
});
