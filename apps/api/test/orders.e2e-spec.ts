import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { StockHolds } from '../src/inventory/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'orders-e2e-';
const MINUTE = 60_000;

describe('/v1/orders (story 07-01): an order from the cart, its snapshot and its holds, in one transaction', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let holds: StockHolds;
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  let shop: { id: string; slug: string };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    holds = app.get(StockHolds);
    shop = await world.shop('Page 237');
  });

  afterAll(async () => {
    await world.cleanUp();
    await app.close();
  });

  /** A reader with a cart of `lines` (copy id, quantity) of the shop. */
  async function readerWithCart(label: string, lines: Array<[string, number]>) {
    const reader = await world.reader(label);
    for (const [id, quantity] of lines) await http().put(`/v1/cart/items/${id}`).set('Cookie', reader.cookie).send({ quantity }).expect(200);
    return reader;
  }
  const order = (cookie: string, idempotencyKey: string = randomUUID()) => http().post('/v1/orders').set('Cookie', cookie).send({ idempotencyKey });
  const activeHoldsOf = (orderId: string) => prisma.stockReservation.findMany({ where: { holderRef: orderId, status: 'ACTIVE' }, orderBy: { listingId: 'asc' } });

  it('creates the order: PENDING_PAYMENT, a BNH-DDMM-NNNN ref, the snapshot, ACTIVE holds for 15 minutes, an empty cart', async () => {
    const impatientes = await world.copy(shop.id, 2, 6500, 'Les Impatientes');
    const petitPays = await world.copy(shop.id, 3, 7500, 'Petit Pays');
    const reader = await readerWithCart('create', [
      [impatientes.id, 1],
      [petitPays.id, 2],
    ]);
    const before = Date.now();
    const res = await order(reader.cookie).expect(201);

    expect(res.body).toMatchObject({
      ref: expect.stringMatching(/^BNH-\d{4}-\d{4}$/),
      status: 'PENDING_PAYMENT',
      mode: 'CUSTOMER_PICKUP',
      store: { slug: shop.slug, name: 'Page 237', district: 'Bastos', address: 'Rue de Page 237, Bastos' },
      booksXaf: 6500 + 2 * 7500,
      deliveryFeeXaf: 0,
      totalXaf: 6500 + 2 * 7500,
    });
    expect(res.body.items).toEqual([
      {
        listingId: impatientes.id,
        quantity: 1,
        unitPriceXaf: 6500,
        title: 'Les Impatientes',
        author: 'Djaïli Amadou Amal',
        editionLabel: 'Emmanuelle Collas · broché · 2020',
        isbn: null,
        condition: 'VERY_GOOD',
        photoUrl: null,
      },
      expect.objectContaining({ listingId: petitPays.id, quantity: 2, unitPriceXaf: 7500, title: 'Petit Pays' }),
    ]);
    // The day and month of the ref are today's in Douala.
    const douala = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Douala', day: '2-digit', month: '2-digit' }).format(new Date()).replace('/', '');
    expect(res.body.ref.slice(4, 8)).toBe(douala);

    const row = await prisma.order.findUniqueOrThrow({ where: { ref: res.body.ref }, include: { items: true, history: true } });
    expect(row.buyerId).toBe(reader.id);
    expect(row.items.map((i) => [i.storeName, i.storeDistrict])).toEqual([
      ['Page 237', 'Bastos'],
      ['Page 237', 'Bastos'],
    ]);
    expect(row.history.map((h) => [h.from, h.to, h.actorId])).toEqual([[null, 'PENDING_PAYMENT', reader.id]]);
    const held = await activeHoldsOf(row.id);
    expect(held.map((h) => [h.listingId, h.quantity])).toEqual(expect.arrayContaining([
      [impatientes.id, 1],
      [petitPays.id, 2],
    ]));
    expect(held).toHaveLength(2);
    for (const hold of held) expect(hold.expiresAt.getTime()).toBe(row.holdExpiresAt.getTime());
    expect(row.holdExpiresAt.getTime() - before).toBeGreaterThanOrEqual(15 * MINUTE - 5_000);
    expect(row.holdExpiresAt.getTime() - before).toBeLessThanOrEqual(15 * MINUTE + 60_000);
    expect(new Date(res.body.holdExpiresAt).getTime()).toBe(row.holdExpiresAt.getTime());
    expect((await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body).toEqual({ store: null, items: [], booksXaf: 0, count: 0, suggestions: [] });
  });

  it('the order keeps its snapshot when the copy\'s price, title or shop name change', async () => {
    const copy = await world.copy(shop.id, 2, 5000, 'Munyal, les larmes de la patience');
    const reader = await readerWithCart('snapshot', [[copy.id, 1]]);
    const { ref } = (await order(reader.cookie).expect(201)).body as { ref: string };
    const first = (await http().get(`/v1/orders/${ref}`).set('Cookie', reader.cookie).expect(200)).body;

    await prisma.listing.update({ where: { id: copy.id }, data: { priceXaf: 9900 } });
    await prisma.book.update({ where: { id: copy.bookId }, data: { title: 'Un autre titre' } });
    const renamed = await prisma.store.update({ where: { id: shop.id }, data: { name: 'Page 238' } });
    try {
      const after = (await http().get(`/v1/orders/${ref.toLowerCase()}`).set('Cookie', reader.cookie).expect(200)).body;
      expect(after).toEqual(first);
      expect(after.items[0]).toMatchObject({ unitPriceXaf: 5000, title: 'Munyal, les larmes de la patience' });
      expect(after.store.name).toBe('Page 237');
    } finally {
      await prisma.store.update({ where: { id: renamed.id }, data: { name: 'Page 237' } });
    }
  });

  it('the same key twice, also at once, makes one order and one set of holds; both answers name it', async () => {
    const copy = await world.copy(shop.id, 5, 4000, 'Walaande');
    const reader = await readerWithCart('idem', [[copy.id, 2]]);
    const key = randomUUID();
    const [a, b] = await Promise.all([order(reader.cookie, key), order(reader.cookie, key)]);
    expect([a.status, b.status].sort((x, y) => x - y)).toEqual([200, 201]);
    expect(a.body.ref).toBe(b.body.ref);
    const again = await order(reader.cookie, key.toUpperCase()).expect(200);
    expect(again.body).toEqual(a.status === 201 ? a.body : b.body);

    const orders = await prisma.order.findMany({ where: { buyerId: reader.id }, select: { id: true } });
    expect(orders).toHaveLength(1);
    expect(await prisma.stockReservation.count({ where: { holderRef: orders[0]!.id } })).toBe(1);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: copy.id } })).reservedQuantity).toBe(2);
  });

  it('two tabs with two keys: the second finds the cart empty (409 CART_EMPTY)', async () => {
    const copy = await world.copy(shop.id, 5, 4000, 'Mistiriijo');
    const reader = await readerWithCart('tabs', [[copy.id, 1]]);
    const answers = await Promise.all([order(reader.cookie), order(reader.cookie)]);
    expect(answers.map((r) => r.status).sort((x, y) => x - y)).toEqual([201, 409]);
    expect(answers.find((r) => r.status === 409)!.body.error.code).toBe('CART_EMPTY');
    expect(await prisma.order.count({ where: { buyerId: reader.id } })).toBe(1);
  });

  it('a line held by someone else meanwhile: 409 COPIES_UNAVAILABLE naming it, no order, no hold, the cart unchanged', async () => {
    const plenty = await world.copy(shop.id, 3, 3000, 'Petit Pays');
    const last = await world.copy(shop.id, 1, 5500, 'Les Impatientes');
    const reader = await readerWithCart('taken', [
      [plenty.id, 1],
      [last.id, 1],
    ]);
    const cartBefore = (await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body;
    // Another buyer's checkout takes the last copy.
    expect((await holds.reserve({ holderRef: `someone-${randomUUID()}`, idempotencyKey: randomUUID(), lines: [{ listingId: last.id, quantity: 1 }] })).ok).toBe(true);

    const res = await order(reader.cookie).expect(409);
    expect(res.body.error).toMatchObject({ code: 'COPIES_UNAVAILABLE', details: { listingIds: [last.id] } });
    expect(await prisma.order.count({ where: { buyerId: reader.id } })).toBe(0);
    expect(await prisma.stockReservation.count({ where: { listingId: plenty.id } })).toBe(0);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: plenty.id } })).reservedQuantity).toBe(0);
    // The cart is unchanged but for the copy's own availability, which the API reads now.
    const cartAfter = (await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body;
    expect(cartAfter.items.map((i: { copy: { listingId: string }; quantity: number }) => [i.copy.listingId, i.quantity])).toEqual(
      cartBefore.items.map((i: { copy: { listingId: string }; quantity: number }) => [i.copy.listingId, i.quantity]),
    );
  });

  it('an empty cart is 409 CART_EMPTY', async () => {
    const reader = await world.reader('empty');
    expect((await order(reader.cookie).expect(409)).body.error.code).toBe('CART_EMPTY');
  });

  it("another reader's order is 404, as an unknown ref; no session is 401; a userId or a bad key is refused", async () => {
    const copy = await world.copy(shop.id, 2, 4500, 'Les Impatientes');
    const a = await readerWithCart('owner', [[copy.id, 1]]);
    const b = await world.reader('other');
    const { ref } = (await order(a.cookie).expect(201)).body as { ref: string };

    expect((await http().get(`/v1/orders/${ref}`).set('Cookie', b.cookie).expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');
    await http().get('/v1/orders/BNH-0101-9999').set('Cookie', a.cookie).expect(404);
    await http().get(`/v1/orders/${ref}`).expect(401);
    await http().post('/v1/orders').send({ idempotencyKey: randomUUID() }).expect(401);
    await http().get(`/v1/orders/${ref}`).query({ userId: a.id }).set('Cookie', b.cookie).expect(400);
    await http().post('/v1/orders').set('Cookie', b.cookie).send({ idempotencyKey: randomUUID(), userId: a.id }).expect(400);
    await http().post('/v1/orders').set('Cookie', b.cookie).send({ idempotencyKey: 'not-a-uuid' }).expect(400);
    await http().post('/v1/orders').set('Cookie', b.cookie).send({}).expect(400);
    // B never orders A's cart: B's cart is empty.
    expect((await order(b.cookie).expect(409)).body.error.code).toBe('CART_EMPTY');
  });

  it('the copy deleted later: the order line keeps its snapshot with no listing', async () => {
    const copy = await world.copy(shop.id, 1, 2500, 'Walaande');
    const reader = await readerWithCart('deleted', [[copy.id, 1]]);
    const { ref } = (await order(reader.cookie).expect(201)).body as { ref: string };
    // Only a never-published draft is ever deleted; here a fixture, its holds released first.
    const row = await prisma.order.findUniqueOrThrow({ where: { ref }, select: { id: true } });
    for (const hold of await activeHoldsOf(row.id)) await holds.release(hold.id);
    await prisma.listing.delete({ where: { id: copy.id } });
    const after = (await http().get(`/v1/orders/${ref}`).set('Cookie', reader.cookie).expect(200)).body;
    expect(after.items).toEqual([expect.objectContaining({ listingId: null, title: 'Walaande', unitPriceXaf: 2500 })]);
  });
});
