import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'per-account-limits-e2e-';
const PROOF = process.env.EDGE_PROXY_SECRET!;
/** The suite raises these for every other file; this one runs the real limits (read on each request). */
const LIMIT_VARIABLES = ['CART_ACCOUNT_LIMIT', 'ORDER_ACCOUNT_LIMIT_MINUTE', 'ORDER_ACCOUNT_LIMIT_HOUR', 'LISTING_ACCOUNT_LIMIT', 'COVER_ACCOUNT_LIMIT', 'COVER_STATE_ACCOUNT_LIMIT', 'HANDOVER_ACCOUNT_LIMIT', 'HANDOVER_RENEW_ACCOUNT_LIMIT', 'DRAFT_SAVE_ACCOUNT_LIMIT', 'ISBN_LOOKUP_ACCOUNT_LIMIT', 'FACTS_REPORT_ACCOUNT_LIMIT', 'RATING_ACCOUNT_LIMIT'] as const;

describe('per-account limits (story 14-03): an account cannot hold stock in a loop, whatever its address', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  let shop: { id: string };
  const saved: Partial<Record<(typeof LIMIT_VARIABLES)[number], string>> = {};

  beforeAll(async () => {
    for (const name of LIMIT_VARIABLES) {
      saved[name] = process.env[name];
      delete process.env[name];
    }
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    shop = await world.shop('Les Rayons');
  });

  afterAll(async () => {
    await world.cleanUp();
    await app.close();
    for (const name of LIMIT_VARIABLES) if (saved[name] === undefined) delete process.env[name];
    else process.env[name] = saved[name];
  });

  /** As the web server names a visitor's address. */
  const from = <T extends { set(name: string, value: string): T }>(req: T, ip: string) => req.set('x-binah-client-ip', ip).set('x-binah-edge', PROOF);

  it('cart writes across IPs: the 31st in a minute is 429 RATE_LIMITED with Retry-After; another account on the same IP still writes', async () => {
    const copy = await world.copy(shop.id, 5, 4000);
    const reader = await world.reader('cart');
    const statuses: number[] = [];
    for (let i = 0; i < 30; i++) {
      const ip = `198.51.100.${i + 1}`;
      // Deletes count in the same bucket as the writes (one bot alternating both gets no more).
      const req = i === 10 ? http().delete(`/v1/cart/items/${copy.id}`) : http().put(`/v1/cart/items/${copy.id}`).send({ quantity: 1 });
      statuses.push((await from(req.set('Cookie', reader.cookie), ip)).status);
    }
    expect(statuses.every((s) => s === 200 || s === 204)).toBe(true);

    const refused = await from(http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }), '198.51.100.31');
    expect(refused.status).toBe(429);
    expect(refused.body.error.code).toBe('RATE_LIMITED');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
    // Every cart write route shares the bucket.
    await from(http().delete('/v1/cart').set('Cookie', reader.cookie), '198.51.100.32').expect(429);

    const neighbour = await world.reader('cart-neighbour');
    await from(http().put(`/v1/cart/items/${copy.id}`).set('Cookie', neighbour.cookie).send({ quantity: 1 }), '198.51.100.31').expect(200);
  });

  it('orders per minute and hour: the 6th attempt in a minute is 429 and creates no order nor hold; the 21st in an hour too', async () => {
    const copy = await world.copy(shop.id, 3, 5000, 'Petit Pays');
    const reader = await world.reader('orders');
    // Refused attempts count too: five on an empty cart (a bot probing what is left).
    for (let i = 0; i < 5; i++) {
      const res = await world.orderPickup(reader.cookie);
      expect(res.status).toBe(409);
    }
    await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    const sixth = await world.orderPickup(reader.cookie);
    expect(sixth.status).toBe(429);
    expect(sixth.body.error.code).toBe('RATE_LIMITED');
    expect(Number(sixth.headers['retry-after'])).toBeGreaterThan(0);
    expect(await prisma.order.count({ where: { buyerId: reader.id } })).toBe(0);
    expect(await prisma.stockReservation.count({ where: { listingId: copy.id } })).toBe(0);

    // The hourly limit, the per-minute one lifted for this account's run.
    process.env.ORDER_ACCOUNT_LIMIT_MINUTE = '1000';
    try {
      const hourly = await world.reader('orders-hour');
      for (let i = 0; i < 20; i++) expect((await world.orderPickup(hourly.cookie)).status).toBe(409);
      await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', hourly.cookie).send({ quantity: 1 }).expect(200);
      const twentyFirst = await world.orderPickup(hourly.cookie);
      expect(twentyFirst.status).toBe(429);
      expect(await prisma.order.count({ where: { buyerId: hourly.id } })).toBe(0);
      expect(await prisma.stockReservation.count({ where: { listingId: copy.id } })).toBe(0);
    } finally {
      delete process.env.ORDER_ACCOUNT_LIMIT_MINUTE;
    }
  });

  it('listing creation across IPs: the 31st in a minute is 429 RATE_LIMITED (review 2)', async () => {
    const who = await world.reader('seller');
    await prisma.user.update({ where: { id: who.id }, data: { role: 'SELLER' } });
    await prisma.store.create({
      data: { slug: `${PREFIX}seller-shop`, name: 'Les Rayons du vendeur', district: 'Bastos', ownerId: who.id, status: 'APPROVED', reviewedAt: new Date(), reviewedById: who.id },
    });
    // The limiter runs before validation: empty bodies (400) count, as refused orders do.
    for (let i = 0; i < 30; i++) {
      const res = await from(http().post('/v1/seller/listings').set('Cookie', who.cookie).send({}), `192.0.2.${i + 1}`);
      expect(res.status).toBe(400);
    }
    const refused = await from(http().post('/v1/seller/listings').set('Cookie', who.cookie).send({}), '192.0.2.31');
    expect(refused.status).toBe(429);
    expect(refused.body.error.code).toBe('RATE_LIMITED');
  });

  it("a copy's draft (« Modifier ») counts with the listing creations (story 15-06 review round 3): the 31st in a minute is 429", async () => {
    const who = await world.reader('draft-seller');
    await prisma.user.update({ where: { id: who.id }, data: { role: 'SELLER' } });
    await prisma.store.create({
      data: { slug: `${PREFIX}draft-shop`, name: 'Les Brouillons', district: 'Bastos', ownerId: who.id, status: 'APPROVED', reviewedAt: new Date(), reviewedById: who.id },
    });
    const unknown = '00000000-0000-4000-8000-000000000000';
    // The limiter runs before the handler: an unknown copy (404) counts too.
    for (let i = 0; i < 30; i++) {
      const res = await from(http().post(`/v1/seller/listings/${unknown}/draft`).set('Cookie', who.cookie), `192.0.2.${i + 151}`);
      expect(res.status).toBe(404);
    }
    const refused = await from(http().post(`/v1/seller/listings/${unknown}/draft`).set('Cookie', who.cookie), '192.0.2.200');
    expect(refused.status).toBe(429);
    expect(refused.body.error.code).toBe('RATE_LIMITED');
  });

  it('cover lookups across IPs (story 15-01 review P2-2): the 11th in a minute is 429 RATE_LIMITED', async () => {
    const who = await world.reader('cover-seller');
    await prisma.user.update({ where: { id: who.id }, data: { role: 'SELLER' } });
    await prisma.store.create({
      data: { slug: `${PREFIX}cover-shop`, name: 'Les Couvertures', district: 'Bastos', ownerId: who.id, status: 'APPROVED', reviewedAt: new Date(), reviewedById: who.id },
    });
    // No contact in tests: each lookup answers « none » without sending anything; the limiter still counts.
    for (let i = 0; i < 10; i++) {
      const res = await from(http().get('/v1/seller/editions/cover?isbn=9782266261548').set('Cookie', who.cookie), `192.0.2.${i + 101}`);
      expect(res.status).toBe(200);
    }
    const refused = await from(http().get('/v1/seller/editions/cover?isbn=9782266261548').set('Cookie', who.cookie), '192.0.2.111');
    expect(refused.status).toBe(429);
    expect(refused.body.error.code).toBe('RATE_LIMITED');
  });

  it('cover state and preview across IPs (story 15-08 review round 1 P3): the 31st in a minute is 429 RATE_LIMITED, the preview counted with the polling', async () => {
    const who = await world.reader('cover-state-seller');
    await prisma.user.update({ where: { id: who.id }, data: { role: 'SELLER' } });
    await prisma.store.create({
      data: { slug: `${PREFIX}cover-state-shop`, name: 'Les Aperçus', district: 'Bastos', ownerId: who.id, status: 'APPROVED', reviewedAt: new Date(), reviewedById: who.id },
    });
    // The polling never queues nor asks the source: each call answers, the limiter counts it.
    for (let i = 0; i < 29; i++) {
      const res = await from(http().get('/v1/seller/editions/cover/state?isbn=9782266261548').set('Cookie', who.cookie), `192.0.2.${i + 121}`);
      expect(res.status).toBe(200);
    }
    // The preview shares the limit: nothing held, 404, the 30th call.
    expect((await from(http().get('/v1/seller/editions/cover/preview?isbn=9782266261548').set('Cookie', who.cookie), '192.0.2.150')).status).toBe(404);
    const refused = await from(http().get('/v1/seller/editions/cover/state?isbn=9782266261548').set('Cookie', who.cookie), '192.0.2.151');
    expect(refused.status).toBe(429);
    expect(refused.body.error.code).toBe('RATE_LIMITED');
  });

  it('handover codes across IPs (story 09-01): the 21st in a minute is 429 RATE_LIMITED, refused calls counted too', async () => {
    const who = await world.reader('handover-seller');
    await prisma.user.update({ where: { id: who.id }, data: { role: 'SELLER' } });
    await prisma.store.create({
      data: { slug: `${PREFIX}handover-shop`, name: 'Les Remises', district: 'Bastos', ownerId: who.id, status: 'APPROVED', reviewedAt: new Date(), reviewedById: who.id },
    });
    // An unknown order: each call is « introuvable », and still counts (walking refs is what the limit stops).
    for (let i = 0; i < 20; i++) {
      const res = await from(http().post('/v1/seller/orders/BNH-0101-0001/handover').set('Cookie', who.cookie).send({ code: '1234' }), `192.0.2.${i + 121}`);
      expect(res.status).toBe(404);
    }
    const refused = await from(http().post('/v1/seller/orders/BNH-0101-0001/handover').set('Cookie', who.cookie).send({ code: '1234' }), '192.0.2.141');
    expect(refused.status).toBe(429);
    expect(refused.body.error).toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('new handover codes across IPs (story 09-03): the 11th in a minute is 429 RATE_LIMITED, refused calls counted too', async () => {
    const who = await world.reader('renew-reader');
    // An unknown order: each call is « introuvable », and still counts (walking the reader's refs is what the limit stops).
    for (let i = 0; i < 10; i++) {
      const res = await from(http().post('/v1/orders/BNH-0101-0001/handover-code/renew').set('Cookie', who.cookie).send(), `192.0.2.${i + 161}`);
      expect(res.status).toBe(404);
    }
    const refused = await from(http().post('/v1/orders/BNH-0101-0001/handover-code/renew').set('Cookie', who.cookie).send(), '192.0.2.171');
    expect(refused.status).toBe(429);
    expect(refused.body.error).toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('ratings across IPs (story 18-04): the 21st in an hour is 429 RATE_LIMITED, refused calls counted too', async () => {
    const who = await world.reader('rating-reader');
    // An unknown order: each call is « introuvable », and still counts.
    const rate = (ip: string) => from(http().post('/v1/orders/BNH-0101-0001/rating').set('Cookie', who.cookie).send({ stars: 4, tags: [] }), ip);
    for (let i = 0; i < 20; i++) expect((await rate(`192.0.2.${i + 181}`)).status).toBe(404);
    const refused = await rate('192.0.2.201');
    expect(refused.status).toBe(429);
    expect(refused.body.error).toMatchObject({ code: 'RATE_LIMITED', details: { limit: 'perUserRating' } });
  });

  it('signed out is 401 before the per-user limiter counts it', async () => {
    const copy = await world.copy(shop.id, 1, 3000, 'Une saison blanche');
    const statuses: number[] = [];
    for (let i = 0; i < 35; i++) statuses.push((await from(http().put(`/v1/cart/items/${copy.id}`).send({ quantity: 1 }), '203.0.113.77')).status);
    expect(new Set(statuses)).toEqual(new Set([401]));
    for (let i = 0; i < 7; i++) await from(http().post('/v1/orders').send({}), '203.0.113.77').expect(401);
  });
});
