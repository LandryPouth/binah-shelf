import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { createAlias } from '../src/catalog/title-aliases/title-aliases.js';
import { StockHolds } from '../src/inventory/public/index.js';
import { OrderPayments } from '../src/orders/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartKeyOfView, cartWorld, READER_PASS } from './fixtures/cart-world.js';
import { createWork } from './fixtures/works.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'checkout-e2e-';

type Zone = { id: string; feeXaf: number; label: string; restOfCity: boolean };
type Grid = { districts: Array<{ district: string; zoneId: string; feeXaf: number }>; rests: Array<{ city: string; zoneId: string; feeXaf: number }> };
type Slot = { key: string; label: string; date: string; weekday: number; from: number; to: number };

describe('/v1/checkout and POST /v1/orders with a handover (story 07-04)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  const deletedIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await world.cleanUp(deletedIds);
    await app.close();
  });

  /** Page 237 with zones Bastos, Nlongkak (1 000 F) and « Reste de Yaoundé » (2 000 F), or without the rest. */
  async function page237(withRest = true) {
    const shop = await world.shop('Page 237');
    await prisma.store.update({ where: { id: shop.id }, data: { pickupNote: 'en face de la pharmacie' } });
    await setZones(shop.id, [
      { districts: ['Bastos', 'Nlongkak'], restOfCity: false, delay: 'NEXT_DAY', feeXaf: 1000 },
      ...(withRest ? [{ districts: [], restOfCity: true, delay: 'WITHIN_48H' as const, feeXaf: 2000 }] : []),
    ]);
    return shop;
  }

  /** The zones written anew, as the settings save them (story 07-03): new ids each time. */
  async function setZones(
    storeId: string,
    zones: Array<{ districts: string[]; restOfCity: boolean; delay: 'NEXT_DAY' | 'WITHIN_48H'; feeXaf: number }>,
  ) {
    await prisma.deliveryZone.deleteMany({ where: { storeId } });
    await prisma.deliveryZone.createMany({ data: zones.map((zone, position) => ({ ...zone, storeId, position, city: 'YAOUNDE' })) });
  }

  /** A reader with `lines` (copy id, quantity) in their cart. */
  async function readerWithCart(label: string, lines: Array<[string, number]>) {
    const reader = await world.reader(label);
    for (const [id, quantity] of lines) await http().put(`/v1/cart/items/${id}`).set('Cookie', reader.cookie).send({ quantity }).expect(200);
    return reader;
  }

  async function checkout(cookie: string) {
    return (await http().get('/v1/checkout').set('Cookie', cookie).expect(200)).body as {
      cart: { booksXaf: number; items: unknown[] };
      options: { zones: Zone[]; grid: Grid; pickup: { address: string; slots: Slot[] }; paused: { until: string } | null } | null;
      addresses: Array<{ id: string; label: string; recipientName: string; phone: string; district: string; addressLine: string; landmark: string | null }>;
    };
  }

  const NEW_ADDRESS = { label: 'Maison', name: 'Aïcha N.', phone: '6 90 12 34 56', district: 'Bastos', addressLine: 'Rue 1.839, portail bleu', landmark: 'après la pharmacie' };
  /** The books total and the lines the page shows now (`GET /v1/cart`), as « Payer » sends them (review rounds 1 and 2). */
  const cartNow = async (cookie: string) => {
    const cart = (await http().get('/v1/cart').set('Cookie', cookie).expect(200)).body;
    return { booksXaf: cart.booksXaf as number, serviceFeeXaf: cart.serviceFeeXaf as number, cartKey: cartKeyOfView(cart) };
  };
  /** A delivery order with the zone's fee and the cart as shown now; `extra` overrides any field. */
  const deliver = (cookie: string, zone: Zone, extra: Record<string, unknown> = { address: NEW_ADDRESS }) => {
    // A supertest Test is itself a thenable: carried in an object, so it runs only on `expect`.
    const sent = cartNow(cookie).then((shown) => ({
      test: http()
        .post('/v1/orders')
        .set('Cookie', cookie)
        .send({ idempotencyKey: randomUUID(), mode: 'SELLER_DELIVERY', zoneId: zone.id, feeXaf: zone.feeXaf, ...shown, acceptTerms: true, ...extra }),
    }));
    return { expect: (status: number) => sent.then(({ test }) => test.expect(status)) };
  };

  it('delivery to Bastos: fee 1 000 F, total 14 000 F, the snapshot holds zone, delay, name, phone, district, address and landmark', async () => {
    const shop = await page237();
    const a = await world.copy(shop.id, 2, 7500, 'Les Impatientes');
    const b = await world.copy(shop.id, 2, 5500, 'Petit Pays');
    const reader = await readerWithCart('bastos', [
      [a.id, 1],
      [b.id, 1],
    ]);
    const view = await checkout(reader.cookie);
    expect(view.cart.booksXaf).toBe(13_000);
    expect(view.options!.zones.map((z) => [z.label, z.feeXaf])).toEqual([
      ['Bastos, Nlongkak', 1000],
      ['Reste de Yaoundé', 2000],
    ]);
    // The price of each district, and of the rest of the city (story 07-08); no carrier anywhere.
    const [near, rest] = view.options!.zones as [Zone, Zone];
    expect(view.options!.grid).toEqual({
      districts: [
        { district: 'Bastos', city: 'YAOUNDE', zoneId: near.id, delay: 'NEXT_DAY', feeXaf: 1000 },
        { district: 'Nlongkak', city: 'YAOUNDE', zoneId: near.id, delay: 'NEXT_DAY', feeXaf: 1000 },
      ],
      rests: [{ city: 'YAOUNDE', zoneId: rest.id, delay: 'WITHIN_48H', feeXaf: 2000 }],
    });
    expect(JSON.stringify(view)).not.toMatch(/carrier|PARTNER/i);

    const res = await deliver(reader.cookie, view.options!.zones[0]!).expect(201);
    expect(res.body).toMatchObject({
      mode: 'SELLER_DELIVERY',
      booksXaf: 13_000,
      deliveryFeeXaf: 1000,
      serviceFeeXaf: 1690,
      totalXaf: 15_690,
      handover: {
        zoneLabel: 'Bastos, Nlongkak',
        delayLabel: 'Demain',
        recipientName: 'Aïcha N.',
        recipientPhone: '+237690123456',
        district: 'Bastos',
        addressLine: 'Rue 1.839, portail bleu',
        landmark: 'après la pharmacie',
        pickupAddress: null,
        pickupSlot: null,
        // Story 12-08: the same facts as data, for the page's language.
        delay: 'NEXT_DAY',
        restOfCity: null,
        pickupWindow: null,
      },
    });
    const row = await prisma.order.findUniqueOrThrow({ where: { ref: res.body.ref } });
    expect(row).toMatchObject({ mode: 'SELLER_DELIVERY', recipientPhoneVerified: false });
    expect(row).not.toHaveProperty('carrier');
    expect(row.termsAcceptedAt).toBeInstanceOf(Date);
  });

  it('story 15-12 (criterion 10): the « Houseboy » copy added from the page « Une vie de boy » is the one in the cart, the order, the stock and the parcel, under its title', async () => {
    const shop = await page237();
    const owner = await world.reader('two-titles-owner');
    await prisma.user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() } });
    await prisma.store.update({ where: { id: shop.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id } });
    const author = `Ferdinand Témoin ${randomUUID().slice(0, 8).replace(/[0-9]/g, (d) => 'ghijklmnop'[Number(d)]!)}`;
    const printing = async (title: string, language: string, isbn: string, priceXaf: number) => {
      const book = await createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title, author, language }, { isbn });
      const listing = await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf, condition: 'VERY_GOOD', quantity: 2 } });
      return { id: book.id, slug: book.slug, listingId: listing.id };
    };
    const en = await printing('Houseboy commandé', 'en', '9782379351174', 3000);
    const fr = await printing('Une vie de boy commandée', 'fr', '9782379351181', 6000);
    await prisma.$transaction((tx) => createAlias(tx, fr.id, { title: 'Houseboy commandé', language: 'en', source: 'OPEN_LIBRARY', sourceRef: '/books/OL1M' }));

    const page = (await http().get(`/v1/books/${fr.slug}`).set('Accept-Language', 'fr').expect(200)).body as { offers: Array<{ listingId: string; title: string | null }> };
    const picked = page.offers.find((offer) => offer.title === 'Houseboy commandé')!;
    expect(picked.listingId).toBe(en.listingId);
    const reader = await readerWithCart('two-titles', [[picked.listingId, 1]]);
    const cart = (await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body as { items: unknown[] };
    expect(cart.items).toHaveLength(1);
    expect(JSON.stringify(cart.items)).toContain('Houseboy commandé');
    expect(JSON.stringify(cart.items)).not.toContain('Une vie de boy commandée');

    const ref = (await world.orderPickup(reader.cookie).expect(201)).body.ref as string;
    const order = await prisma.order.findUniqueOrThrow({ where: { ref }, select: { id: true, items: true } });
    expect(order.items).toMatchObject([{ listingId: en.listingId, title: 'Houseboy commandé', unitPriceXaf: 3000, isbn: '9782379351174' }]);
    expect((await app.get(OrderPayments).markPaid(order.id)).ok).toBe(true);
    const stock = await prisma.listing.findMany({ where: { id: { in: [fr.listingId, en.listingId] } }, select: { id: true, quantity: true } });
    expect(Object.fromEntries(stock.map((row) => [row.id, row.quantity]))).toEqual({ [fr.listingId]: 2, [en.listingId]: 1 });
    const parcel = (await http().get(`/v1/seller/orders/${ref}`).set('Cookie', owner.cookie).expect(200)).body as { items: Array<{ title: string; unitPriceXaf: number }> };
    expect(parcel.items).toMatchObject([{ title: 'Houseboy commandé', unitPriceXaf: 3000 }]);
  });

  it('story 15-11 (criterion 8): the French copy added from the grouped page is the one in the cart, the order, the stock and the shop’s parcel', async () => {
    const shop = await page237();
    const owner = await world.reader('works-owner');
    await prisma.user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() } });
    await prisma.store.update({ where: { id: shop.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id } });
    const printing = async (language: string, edition: { isbn: string; publisher: string; publishedYear: number }, priceXaf: number) => {
      const book = await createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title: 'Profondeur commandée', author: 'Cal Témoin', language }, edition);
      const listing = await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf, condition: 'VERY_GOOD', quantity: 2 } });
      return { slug: book.slug, listingId: listing.id };
    };
    const en = await printing('en', { isbn: '9782379351150', publisher: 'Grand Central', publishedYear: 2016 }, 3000);
    const fr = await printing('fr', { isbn: '9782379351167', publisher: 'Alisio', publishedYear: 2017 }, 6000);

    // The page reached by the English address: the French copy is picked on it.
    const page = (await http().get(`/v1/books/${en.slug}`).set('Accept-Language', 'fr').expect(200)).body as { offers: Array<{ listingId: string; language: string }> };
    const picked = page.offers.find((offer) => offer.language === 'fr')!;
    expect(picked.listingId).toBe(fr.listingId);
    const reader = await readerWithCart('works', [[picked.listingId, 1]]);
    const cart = (await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body as { booksXaf: number; items: Array<{ copy: { listingId: string } }> };
    expect([cart.booksXaf, cart.items.map((item) => item.copy.listingId)]).toEqual([6000, [fr.listingId]]);

    const ref = (await world.orderPickup(reader.cookie).expect(201)).body.ref as string;
    const order = await prisma.order.findUniqueOrThrow({ where: { ref }, select: { id: true, items: true } });
    expect(order.items).toMatchObject([{ listingId: fr.listingId, unitPriceXaf: 6000, isbn: '9782379351167', editionLabel: expect.stringContaining('Alisio') }]);
    expect((await app.get(OrderPayments).markPaid(order.id)).ok).toBe(true);
    // The stock taken is the French copy's; the English one keeps both.
    const stock = await prisma.listing.findMany({ where: { id: { in: [fr.listingId, en.listingId] } }, select: { id: true, quantity: true } });
    expect(Object.fromEntries(stock.map((row) => [row.id, row.quantity]))).toEqual({ [fr.listingId]: 1, [en.listingId]: 2 });
    const parcel = (await http().get(`/v1/seller/orders/${ref}`).set('Cookie', owner.cookie).expect(200)).body as { items: Array<{ editionLabel: string; unitPriceXaf: number }> };
    expect(parcel.items).toMatchObject([{ unitPriceXaf: 6000, editionLabel: expect.stringContaining('Alisio') }]);
  });

  it('delivery to a rest-of-city district: SELLER_DELIVERY, its fee and label; old mode 400; stale fee 409', async () => {
    const shop = await page237();
    const copy = await world.copy(shop.id, 3, 6000);
    const reader = await readerWithCart('two-modes', [[copy.id, 1]]);
    const view = await checkout(reader.cookie);
    // « Autre quartier de Yaoundé » → « Mvog-Mbi »: the rest of the city's price, from the grid.
    const rest = view.options!.grid.rests[0]!;
    expect(rest).toMatchObject({ city: 'YAOUNDE', feeXaf: 2000 });
    const zone = view.options!.zones.find((z) => z.id === rest.zoneId)!;
    const mvogMbi = { address: { ...NEW_ADDRESS, district: 'Mvog-Mbi' } };

    // The old third mode is gone: refused (400), never read as a delivery.
    const old = await deliver(reader.cookie, zone, { ...mvogMbi, mode: 'SELLER_PARTNER_DELIVERY' }).expect(400);
    expect(old.body.error.code).toBe('VALIDATION_FAILED');
    expect(old.body.error.details.map((d: { field: string }) => d.field)).toEqual(['mode']);
    // A carrier sent with the order is an unknown field.
    expect((await deliver(reader.cookie, zone, { ...mvogMbi, carrier: 'PARTNER' }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');

    // The seller reprices Nlongkak's zone after the page loaded: the fee shown is stale, 409 with the new grid.
    const nlongkak = view.options!.grid.districts.find((d) => d.district === 'Nlongkak')!;
    const near = view.options!.zones.find((z) => z.id === nlongkak.zoneId)!;
    await prisma.deliveryZone.update({ where: { id: near.id }, data: { feeXaf: 1200 } });
    const stale = await deliver(reader.cookie, near, { address: { ...NEW_ADDRESS, district: 'Nlongkak' } }).expect(409);
    expect(stale.body.error.code).toBe('HANDOVER_CHANGED');
    expect(stale.body.error.details.options.grid.districts.find((d: { district: string }) => d.district === 'Nlongkak').feeXaf).toBe(1200);
    expect(await prisma.order.count({ where: { buyerId: reader.id } })).toBe(0);

    const made = await deliver(reader.cookie, zone, mvogMbi).expect(201);
    expect(made.body).toMatchObject({
      mode: 'SELLER_DELIVERY',
      deliveryFeeXaf: 2000,
      serviceFeeXaf: 780,
      totalXaf: 8780,
      handover: { zoneLabel: 'Reste de Yaoundé', delayLabel: 'Sous 48 h', district: 'Mvog-Mbi' },
    });
  });

  it('pickup « Samedi · 9 h – 12 h »-like slot: CUSTOMER_PICKUP, fee 0, the shop’s address and that slot in the snapshot', async () => {
    const shop = await page237();
    const copy = await world.copy(shop.id, 1, 6000);
    const reader = await readerWithCart('pickup', [[copy.id, 1]]);
    const slot = (await checkout(reader.cookie)).options!.pickup.slots[0]!;
    const res = await http()
      .post('/v1/orders')
      .set('Cookie', reader.cookie)
      .send({ idempotencyKey: randomUUID(), mode: 'CUSTOMER_PICKUP', feeXaf: 0, booksXaf: 6000, serviceFeeXaf: 780, cartKey: `${copy.id}:1`, acceptTerms: true, pickupSlot: slot.key, recipient: { name: 'Aïcha N.', phone: '+237 6 90 12 34 56' } })
      .expect(201);
    expect(res.body).toMatchObject({
      mode: 'CUSTOMER_PICKUP',
      deliveryFeeXaf: 0,
      serviceFeeXaf: 780,
      totalXaf: 6780,
      handover: {
        pickupAddress: 'Rue de Page 237, Bastos · en face de la pharmacie',
        pickupSlot: slot.label,
        recipientPhone: '+237690123456',
        district: null,
        // Story 12-08: the half-day as data, with its ISO weekday, for the page's language.
        delay: null,
        restOfCity: null,
        pickupWindow: { day: slot.date, weekday: slot.weekday, from: slot.from, to: slot.to },
      },
    });
    // GET answers the same facts.
    const read = await http().get(`/v1/orders/${res.body.ref}`).set('Cookie', reader.cookie).expect(200);
    expect(read.body.handover.pickupWindow).toEqual({ day: slot.date, weekday: slot.weekday, from: slot.from, to: slot.to });
    // A pickup's phone is the order's only: no address saved.
    expect(await prisma.deliveryAddress.count({ where: { userId: reader.id } })).toBe(0);
  });

  it('fee changed after load: 409 HANDOVER_CHANGED with the new options, no order, no hold; the new fee then shows; an order paid before keeps 1 000 F', async () => {
    const shop = await page237();
    const copy = await world.copy(shop.id, 3, 13_000);
    const early = await readerWithCart('early', [[copy.id, 1]]);
    const first = await deliver(early.cookie, (await checkout(early.cookie)).options!.zones[0]!).expect(201);

    const reader = await readerWithCart('stale', [[copy.id, 1]]);
    const seen = (await checkout(reader.cookie)).options!.zones[0]!;
    await setZones(shop.id, [{ districts: ['Bastos', 'Nlongkak'], restOfCity: false, delay: 'NEXT_DAY', feeXaf: 1500 }]);

    // One key for the whole visit, as the page keeps it after a 409 (review round 1, P3).
    const key = randomUUID();
    const refused = await deliver(reader.cookie, seen, { address: NEW_ADDRESS, idempotencyKey: key }).expect(409);
    expect(refused.body.error.code).toBe('HANDOVER_CHANGED');
    expect(refused.body.error.details.options.zones.map((z: Zone) => z.feeXaf)).toEqual([1500]);
    expect(await prisma.order.count({ where: { buyerId: reader.id } })).toBe(0);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: copy.id } })).reservedQuantity).toBe(1);
    expect(await prisma.deliveryAddress.count({ where: { userId: reader.id } })).toBe(0);
    expect((await checkout(reader.cookie)).cart.items).toHaveLength(1);

    // Same zone id but a fee the page did not show (a settings save that kept the row): refused too.
    const fresh = (await checkout(reader.cookie)).options!.zones[0]!;
    expect(fresh.feeXaf).toBe(1500);
    expect((await deliver(reader.cookie, { ...fresh, feeXaf: 1000 }, { address: NEW_ADDRESS, idempotencyKey: key }).expect(409)).body.error.code).toBe('HANDOVER_CHANGED');
    // The 409s wrote nothing under that key: the same key with the fee now makes the order (201),
    // and once more answers that one order (200), never a second.
    const made = await deliver(reader.cookie, fresh, { address: NEW_ADDRESS, idempotencyKey: key }).expect(201);
    expect(made.body).toMatchObject({ deliveryFeeXaf: 1500, serviceFeeXaf: 1690, totalXaf: 16_190 });
    const again = await deliver(reader.cookie, fresh, { address: NEW_ADDRESS, idempotencyKey: key }).expect(200);
    expect(again.body.ref).toBe(made.body.ref);
    expect(await prisma.order.count({ where: { buyerId: reader.id } })).toBe(1);

    const kept = (await http().get(`/v1/orders/${first.body.ref}`).set('Cookie', early.cookie).expect(200)).body;
    expect(kept).toMatchObject({ deliveryFeeXaf: 1000, totalXaf: 15_690 });
  });

  it('the cart changed after the page (another tab, a new price): 409 CART_CHANGED with the books total now, no order, no hold, no address saved; the total now then orders (review round 1, P2)', async () => {
    const shop = await page237();
    const a = await world.copy(shop.id, 2, 7500, 'Les Impatientes');
    const b = await world.copy(shop.id, 2, 5500, 'Petit Pays');
    const reader = await readerWithCart('cart-changed', [[a.id, 1]]);
    const view = await checkout(reader.cookie);
    expect(view.cart.booksXaf).toBe(7500);
    const zone = view.options!.zones[0]!;
    const key = randomUUID();

    // Another tab adds a copy: « Payer 8 500 F » must not make a 14 000 F order.
    await http().put(`/v1/cart/items/${b.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    const added = await deliver(reader.cookie, zone, { address: NEW_ADDRESS, idempotencyKey: key, booksXaf: view.cart.booksXaf }).expect(409);
    expect(added.body.error).toMatchObject({ code: 'CART_CHANGED', details: { booksXaf: 13_000 } });
    expect(added.body.error.message).toContain('Votre panier a changé');

    // The seller changes a price: refused too, with the total now.
    await prisma.listing.update({ where: { id: a.id }, data: { priceXaf: 8000 } });
    const repriced = await deliver(reader.cookie, zone, { address: NEW_ADDRESS, idempotencyKey: key, booksXaf: 13_000 }).expect(409);
    expect(repriced.body.error).toMatchObject({ code: 'CART_CHANGED', details: { booksXaf: 13_500 } });

    expect(await prisma.order.count({ where: { buyerId: reader.id } })).toBe(0);
    for (const id of [a.id, b.id]) expect((await prisma.listing.findUniqueOrThrow({ where: { id } })).reservedQuantity).toBe(0);
    expect(await prisma.deliveryAddress.count({ where: { userId: reader.id } })).toBe(0);
    expect((await checkout(reader.cookie)).cart.items).toHaveLength(2);

    // The page refreshed shows 13 500 F: the same key with that total makes the order.
    const made = await deliver(reader.cookie, zone, { address: NEW_ADDRESS, idempotencyKey: key, booksXaf: 13_500 }).expect(201);
    expect(made.body).toMatchObject({ booksXaf: 13_500, deliveryFeeXaf: 1000, serviceFeeXaf: 1755, totalXaf: 16_255 });
  });

  it('a book swapped for another at the same total: 409 CART_CHANGED, nothing written; the lines now then order (review round 2)', async () => {
    const shop = await page237();
    const a = await world.copy(shop.id, 2, 5000, 'Les Impatientes');
    const c = await world.copy(shop.id, 2, 5000, 'Munyal');
    const reader = await readerWithCart('swapped', [[a.id, 1]]);
    const view = await checkout(reader.cookie);
    const shown = { booksXaf: view.cart.booksXaf, serviceFeeXaf: 650, cartKey: cartKeyOfView(view.cart as never) };
    expect(shown).toEqual({ booksXaf: 5000, serviceFeeXaf: 650, cartKey: `${a.id}:1:fr` });
    const zone = view.options!.zones[0]!;
    const key = randomUUID();

    // Another tab: Les Impatientes out, Munyal in, the same 5 000 F. « Payer » must not order Munyal.
    await http().put(`/v1/cart/items/${c.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    await prisma.cartItem.deleteMany({ where: { listingId: a.id, cart: { userId: reader.id } } });
    expect((await checkout(reader.cookie)).cart.booksXaf).toBe(5000);
    const swapped = await deliver(reader.cookie, zone, { address: NEW_ADDRESS, idempotencyKey: key, ...shown }).expect(409);
    expect(swapped.body.error).toMatchObject({ code: 'CART_CHANGED', details: { booksXaf: 5000 } });
    expect(await prisma.order.count({ where: { buyerId: reader.id } })).toBe(0);
    for (const id of [a.id, c.id]) expect((await prisma.listing.findUniqueOrThrow({ where: { id } })).reservedQuantity).toBe(0);
    expect(await prisma.deliveryAddress.count({ where: { userId: reader.id } })).toBe(0);

    // The page refreshed lists Munyal: the same key with the lines now makes the order.
    const made = await deliver(reader.cookie, zone, { address: NEW_ADDRESS, idempotencyKey: key }).expect(201);
    expect(made.body.items.map((item: { listingId: string }) => item.listingId)).toEqual([c.id]);
  });

  /** The printing's language written anew, as a seller's or the owner's correction does. */
  const correct = (bookId: string, language: string | null) => prisma.book.update({ where: { id: bookId }, data: { language } });

  it('a language corrected between the page and « Payer »: 409 CART_CHANGED, no order, no hold, no address; the cart says the new one, which then orders and is frozen (story 15-15, criterion 4)', async () => {
    const shop = await page237();
    const a = await world.copy(shop.id, 2, 6000, 'Deep Work');
    const b = await world.copy(shop.id, 2, 6500, 'Deep Work', 'en');
    const reader = await readerWithCart('language', [
      [a.id, 1],
      [b.id, 1],
    ]);
    const view = await checkout(reader.cookie);
    const shown = { booksXaf: view.cart.booksXaf, cartKey: cartKeyOfView(view.cart as never) };
    expect(shown.cartKey).toBe([`${a.id}:1:fr`, `${b.id}:1:en`].sort().join(','));
    const zone = view.options!.zones[0]!;
    const key = randomUUID();

    await correct(b.bookId, 'de');
    const refused = await deliver(reader.cookie, zone, { address: NEW_ADDRESS, idempotencyKey: key, ...shown }).expect(409);
    expect(refused.body.error).toMatchObject({ code: 'CART_CHANGED', details: { booksXaf: 12_500 } });
    expect(refused.body.error.message).toContain('Vérifiez vos livres et le total avant de payer.');
    expect(await prisma.order.count({ where: { buyerId: reader.id } })).toBe(0);
    for (const id of [a.id, b.id]) expect(await prisma.listing.findUniqueOrThrow({ where: { id } })).toMatchObject({ quantity: 2, reservedQuantity: 0 });
    expect(await prisma.deliveryAddress.count({ where: { userId: reader.id } })).toBe(0);

    // The same « Payer » sent again is refused again; the page reloaded sends the language it now shows, with the same key.
    await deliver(reader.cookie, zone, { address: NEW_ADDRESS, idempotencyKey: key, ...shown }).expect(409);
    const made = await deliver(reader.cookie, zone, { address: NEW_ADDRESS, idempotencyKey: key }).expect(201);
    expect(made.body.items.map((item: { language: string | null }) => item.language).sort()).toEqual(['de', 'fr']);
    // The same key again answers that order, whatever was corrected since.
    await correct(b.bookId, 'it');
    const again = await deliver(reader.cookie, zone, { address: NEW_ADDRESS, idempotencyKey: key, ...shown }).expect(200);
    expect(again.body.ref).toBe(made.body.ref);
    expect(again.body.items.map((item: { language: string | null }) => item.language).sort()).toEqual(['de', 'fr']);
  });

  it('a language corrected while « Payer » waits for the copies: refused; corrected to none, or given to an unknown one, too (story 15-15)', async () => {
    const shop = await page237();
    const a = await world.copy(shop.id, 2, 6000, 'Munyal', null);
    const reader = await readerWithCart('language-unknown', [[a.id, 1]]);
    const view = await checkout(reader.cookie);
    const zone = view.options!.zones[0]!;
    const shown = { booksXaf: view.cart.booksXaf, cartKey: cartKeyOfView(view.cart as never) };
    expect(shown.cartKey).toBe(`${a.id}:1:-`);
    await correct(a.bookId, 'fr');
    await deliver(reader.cookie, zone, { address: NEW_ADDRESS, ...shown }).expect(409);

    // Corrected while the order is under way, after the copy's facts were read and before the copy is
    // locked: the language read under the lock is the one compared, so the order is refused.
    const current = await cartNow(reader.cookie);
    expect(current.cartKey).toBe(`${a.id}:1:fr`);
    const holds = app.get(StockHolds);
    const reserveIn = holds.reserveIn.bind(holds);
    const spy = vi.spyOn(holds, 'reserveIn').mockImplementationOnce(async (tx, request, now) => {
      await correct(a.bookId, null);
      return reserveIn(tx, request, now);
    });
    try {
      const refused = await deliver(reader.cookie, zone, { address: NEW_ADDRESS, ...current }).expect(409);
      expect(refused.body.error.code).toBe('CART_CHANGED');
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
    expect(await prisma.order.count({ where: { buyerId: reader.id } })).toBe(0);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: a.id } })).reservedQuantity).toBe(0);
  });

  it('a page opened before the deployment sends the old cartKey and orders: the language of the day is kept (story 15-15, criterion 4)', async () => {
    const shop = await page237();
    const a = await world.copy(shop.id, 2, 6500, 'Deep Work', 'en');
    const reader = await readerWithCart('old-tab', [[a.id, 1]]);
    const view = await checkout(reader.cookie);
    const zone = view.options!.zones[0]!;
    // The old form is still compared as before: another quantity is refused.
    await deliver(reader.cookie, zone, { address: NEW_ADDRESS, booksXaf: 6500, cartKey: `${a.id}:2` }).expect(409);
    // Half a form of each is neither.
    await deliver(reader.cookie, zone, { address: NEW_ADDRESS, booksXaf: 6500, cartKey: `${a.id}:1:EN` }).expect(400);
    const made = await deliver(reader.cookie, zone, { address: NEW_ADDRESS, booksXaf: 6500, cartKey: `${a.id}:1` }).expect(201);
    expect(made.body.items).toMatchObject([{ language: 'en', title: 'Deep Work' }]);
  });

  it('a district no zone covers with no « reste de la ville »: 409; a bad phone, missing terms or a field of the other mode: 400', async () => {
    const shop = await page237(false);
    const copy = await world.copy(shop.id, 2, 4000);
    const reader = await readerWithCart('validation', [[copy.id, 1]]);
    const view = await checkout(reader.cookie);
    const bastos = view.options!.zones[0]!;
    const shown = { booksXaf: view.cart.booksXaf, serviceFeeXaf: 520, cartKey: cartKeyOfView(view.cart as never) };
    const pickupShown = { idempotencyKey: randomUUID(), mode: 'CUSTOMER_PICKUP', feeXaf: 0, ...shown, acceptTerms: true, pickupSlot: view.options!.pickup.slots[0]!.key };

    const uncovered = await deliver(reader.cookie, bastos, { address: { ...NEW_ADDRESS, district: 'Mvog-Mbi' } }).expect(409);
    expect(uncovered.body.error.code).toBe('HANDOVER_CHANGED');

    for (const phone of ['12345', '+33 6 12 34 56 78']) {
      const res = await deliver(reader.cookie, bastos, { address: { ...NEW_ADDRESS, phone } }).expect(400);
      expect(res.body.error).toMatchObject({ code: 'VALIDATION_FAILED', message: 'Numéro camerounais attendu (6XX XX XX XX).', details: [{ field: 'address.phone', rules: ['cameroonPhone'] }] });
    }
    const pickupBadPhone = await http()
      .post('/v1/orders')
      .set('Cookie', reader.cookie)
      .send({ ...pickupShown, recipient: { name: 'A', phone: '12345' } })
      .expect(400);
    expect(pickupBadPhone.body.error.message).toBe('Numéro camerounais attendu (6XX XX XX XX).');

    // Each 400 names the field at fault, and only it: a body otherwise complete (the books total and
    // the lines shown), so the refusal cannot come from another missing field (review round 2, P2).
    const fieldsOf = (res: { body: { error: { code: string; details: Array<{ field: string }> } } }) => {
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      return res.body.error.details.map((detail) => detail.field);
    };
    const { acceptTerms: _terms, ...withoutTerms } = { idempotencyKey: randomUUID(), mode: 'SELLER_DELIVERY', zoneId: bastos.id, feeXaf: 1000, ...shown, acceptTerms: true, address: NEW_ADDRESS };
    expect(fieldsOf(await http().post('/v1/orders').set('Cookie', reader.cookie).send(withoutTerms).expect(400))).toEqual(['acceptTerms']);
    expect(fieldsOf(await deliver(reader.cookie, bastos, { address: NEW_ADDRESS, acceptTerms: false }).expect(400))).toEqual(['acceptTerms']);
    expect(fieldsOf(await deliver(reader.cookie, bastos, { address: NEW_ADDRESS, pickupSlot: view.options!.pickup.slots[0]!.key }).expect(400))).toEqual(['pickupSlot']);
    expect(fieldsOf(await deliver(reader.cookie, bastos, { address: undefined }).expect(400))).toEqual(['address']);
    expect(fieldsOf(await deliver(reader.cookie, bastos, { address: { ...NEW_ADDRESS, addressLine: 'x'.repeat(121) } }).expect(400))).toEqual(['address.addressLine']);
    // A pickup naming a delivery's zone or address: 400 on that field (`notForPickup`).
    for (const extra of [{ zoneId: bastos.id }, { address: NEW_ADDRESS }]) {
      const res = await http().post('/v1/orders').set('Cookie', reader.cookie).send({ ...pickupShown, recipient: { name: 'A', phone: '690123456' }, ...extra }).expect(400);
      expect(res.body.error.details).toEqual([{ field: Object.keys(extra)[0], rules: ['notForPickup'] }]);
    }
    // An amount is never taken from the client: a total sent is an unknown field.
    expect(fieldsOf(await deliver(reader.cookie, bastos, { address: NEW_ADDRESS, totalXaf: 1 }).expect(400))).toEqual(['totalXaf']);
    expect(await prisma.order.count({ where: { buyerId: reader.id } })).toBe(0);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: copy.id } })).reservedQuantity).toBe(0);
  });

  it('a first order saves its address, prefilled next time; with 5 saved, a sixth replaces the least recently used', async () => {
    const shop = await page237();
    const copy = await world.copy(shop.id, 20, 2000);
    const reader = await world.reader('addresses');
    const orderTo = async (address: Record<string, unknown>) => {
      await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
      const view = await checkout(reader.cookie);
      const zone = view.options!.zones.find((z) => z.restOfCity)!;
      await deliver(reader.cookie, zone, address).expect(201);
      // Paid or not, the next order is not capped by pending ones here.
      await prisma.order.updateMany({ where: { buyerId: reader.id }, data: { holdExpiresAt: new Date(Date.now() - 60_000) } });
    };

    await orderTo({ address: { ...NEW_ADDRESS, district: 'Essos', addressLine: 'Rue 1' } });
    const saved = (await checkout(reader.cookie)).addresses;
    expect(saved).toEqual([{ id: expect.any(String), label: 'Maison', recipientName: 'Aïcha N.', phone: '+237690123456', city: 'YAOUNDE', district: 'Essos', addressLine: 'Rue 1', landmark: 'après la pharmacie' }]);

    // The same address typed again (another label and landmark, the phone written otherwise): no
    // copy, the saved one is touched and takes the new label and landmark (review round 2).
    await orderTo({ address: { ...NEW_ADDRESS, label: 'Bureau', phone: '+237 690 12 34 56', district: 'Essos', addressLine: 'Rue 1', landmark: 'portail vert' } });
    expect((await checkout(reader.cookie)).addresses).toEqual([{ ...saved[0]!, label: 'Bureau', landmark: 'portail vert' }]);
    expect(await prisma.deliveryAddress.count({ where: { userId: reader.id } })).toBe(1);

    // The saved one used again by its id: no copy, it stays first.
    await orderTo({ addressId: saved[0]!.id });
    for (const line of ['Rue 2', 'Rue 3', 'Rue 4', 'Rue 5']) await orderTo({ address: { ...NEW_ADDRESS, district: 'Essos', addressLine: line } });
    let lines = (await checkout(reader.cookie)).addresses.map((a) => a.addressLine);
    expect(lines).toEqual(['Rue 5', 'Rue 4', 'Rue 3', 'Rue 2', 'Rue 1']);
    // Rue 1 used again: Rue 2 is now the least recently used, and the sixth replaces it.
    await orderTo({ addressId: (await checkout(reader.cookie)).addresses.find((a) => a.addressLine === 'Rue 1')!.id });
    await orderTo({ address: { ...NEW_ADDRESS, district: 'Essos', addressLine: 'Rue 6' } });
    lines = (await checkout(reader.cookie)).addresses.map((a) => a.addressLine);
    expect(lines).toEqual(['Rue 6', 'Rue 1', 'Rue 5', 'Rue 4', 'Rue 3']);
    expect(await prisma.deliveryAddress.count({ where: { userId: reader.id } })).toBe(5);
  });

  it("reader B never reads A's addresses nor orders to them; A's deletion removes them, A's orders keep their snapshot", async () => {
    const shop = await page237();
    const copy = await world.copy(shop.id, 5, 3000);
    const a = await readerWithCart('owner', [[copy.id, 1]]);
    const res = await deliver(a.cookie, (await checkout(a.cookie)).options!.zones[0]!).expect(201);
    const [aAddress] = (await checkout(a.cookie)).addresses;

    const b = await readerWithCart('other', [[copy.id, 1]]);
    const bView = await checkout(b.cookie);
    expect(bView.addresses).toEqual([]);
    expect(JSON.stringify(bView)).not.toContain('Aïcha');
    // B naming A's address id: the same answer as an address gone, nothing ordered.
    expect((await deliver(b.cookie, bView.options!.zones[0]!, { addressId: aAddress!.id }).expect(409)).body.error.code).toBe('HANDOVER_CHANGED');
    expect(await prisma.order.count({ where: { buyerId: b.id } })).toBe(0);
    await http().get('/v1/checkout').expect(401);
    await http().get('/v1/checkout').query({ userId: a.id }).set('Cookie', b.cookie).expect(400);

    await http().delete('/v1/me').set('Cookie', a.cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(204);
    deletedIds.push(a.id);
    expect(await prisma.deliveryAddress.count({ where: { userId: a.id } })).toBe(0);
    expect(await prisma.order.findUniqueOrThrow({ where: { ref: res.body.ref } })).toMatchObject({ recipientName: 'Aïcha N.', addressLine: 'Rue 1.839, portail bleu' });
  });

  it('a paused shop: GET says until when, POST answers 409 SHOP_PAUSED, nothing held', async () => {
    const shop = await page237();
    const copy = await world.copy(shop.id, 2, 3000);
    const reader = await readerWithCart('paused', [[copy.id, 1]]);
    const zone = (await checkout(reader.cookie)).options!.zones[0]!;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Douala' }).format(new Date());
    const until = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    await prisma.store.update({ where: { id: shop.id }, data: { ordersPausedFrom: new Date(`${today}T00:00:00Z`), ordersPausedUntil: new Date(`${until}T00:00:00Z`) } });

    expect((await checkout(reader.cookie)).options!.paused).toEqual({ until, note: null });
    const res = await deliver(reader.cookie, zone).expect(409);
    expect(res.body.error).toMatchObject({ code: 'SHOP_PAUSED', details: { until } });
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: copy.id } })).reservedQuantity).toBe(0);
    expect(await prisma.deliveryAddress.count({ where: { userId: reader.id } })).toBe(0);
  });

  it('a shop suspended after the cart was filled: the order is refused, nothing held, no order (story 10-03)', async () => {
    const shop = await world.shop('Feuillets suspendus');
    await setZones(shop.id, [{ districts: ['Bastos'], restOfCity: false, delay: 'NEXT_DAY', feeXaf: 1000 }]);
    const copy = await world.copy(shop.id, 2, 3000);
    const reader = await readerWithCart('suspended', [[copy.id, 1]]);
    const zone = (await checkout(reader.cookie)).options!.zones[0]!;
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });

    const res = await deliver(reader.cookie, zone).expect(409);
    expect(res.body.error).toMatchObject({ code: 'COPIES_UNAVAILABLE', details: { listingIds: [copy.id] } });
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: copy.id } })).reservedQuantity).toBe(0);
    expect(await prisma.order.count({ where: { storeId: shop.id } })).toBe(0);
    expect(await prisma.deliveryAddress.count({ where: { userId: reader.id } })).toBe(0);
  });

  it('an empty cart reads no options; the order is still CART_EMPTY', async () => {
    const reader = await world.reader('empty');
    expect(await checkout(reader.cookie)).toMatchObject({ cart: { items: [], booksXaf: 0 }, options: null, addresses: [] });
    expect((await world.orderPickup(reader.cookie).expect(409)).body.error.code).toBe('CART_EMPTY');
  });
});
