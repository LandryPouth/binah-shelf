import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import type { UserRole } from '../src/identity/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { deliveryOptions } from '../src/shops/public/index.js';
import { createWork } from './fixtures/works.js';
import { cookieHeader } from './identity/account-email-helpers.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** This file's own prefix: users, shops and books it creates start with it and are deleted by it. */
const PREFIX = 'e2e-livraison-';
const PASS = 'lecture8';
const email = (label: string) => `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
const freshPhone = () => `+2376${String(Math.floor(Math.random() * 1e8)).padStart(8, '0').replace(/(0000|9999)$/, '1234')}`;

const PROFILE = {
  tagline: 'Librairie de quartier : littérature africaine, jeunesse et nouveautés.',
  address: 'Rue 1.839, Bastos',
  specialities: ['LITTERATURE_AFRICAINE'],
  activityType: 'SHOP_WITH_PREMISES',
};

/** The two zones of criterion 1 (board Vendeur-reglages). */
const NEAR = { districts: ['Bastos', 'Nlongkak', 'Etoa-Meki'], restOfCity: false, city: 'YAOUNDE', delay: 'NEXT_DAY', feeXaf: 1000 };
const REST = { districts: [], restOfCity: true, city: 'YAOUNDE', delay: 'WITHIN_48H', feeXaf: 2000 };
const WEEK = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, opensAt: 540, closesAt: 1140 })).concat([{ weekday: 6, opensAt: 540, closesAt: 900 }]);

/** Today and a later day, as dates in Douala (UTC+1, no summer time). */
const doualaDate = (days = 0) => new Date(Date.now() + 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);

type Account = { id: string; cookie: string; phone: string };
type Shop = { id: string; slug: string };

describe('delivery and pickup settings (story 07-03)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  let reviewer: Account;
  const books: string[] = [];

  async function account(label: string, role: UserRole = 'READER'): Promise<Account> {
    const address = email(label);
    const res = await http().post('/v1/auth/register').send({ name: `${PREFIX}${label}`, email: address, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email: address }, data: { role, emailVerifiedAt: new Date() } });
    if (role === 'ADMIN') await proveSecondFactor(prisma, user.id);
    const phone = freshPhone();
    const at = new Date();
    await prisma.phoneVerification.create({
      data: { userId: user.id, phoneE164: phone, codeHash: 'a'.repeat(64), createdAt: at, expiresAt: at, consumedAt: at, verifiedAt: at },
    });
    return { id: user.id, cookie: cookieHeader(res), phone };
  }

  async function applied(owner: Account, label: string): Promise<Shop> {
    const created = await http()
      .post('/v1/shop-application')
      .set('Cookie', owner.cookie)
      .send({ ...PROFILE, name: `${PREFIX}${label} ${randomUUID().slice(0, 6)}`, city: 'YAOUNDE', district: 'Bastos' })
      .expect(201);
    await http().post('/v1/shop-application/submit').set('Cookie', owner.cookie).send({ phone: owner.phone }).expect(200);
    const id = created.body.id as string;
    const { slug } = await prisma.store.findUniqueOrThrow({ where: { id }, select: { slug: true } });
    return { id, slug };
  }

  async function seller(label: string): Promise<{ who: Account; shop: Shop }> {
    const who = await account(label);
    const shop = await applied(who, label);
    await http().post(`/v1/admin/shop-applications/${shop.id}/approve`).set('Cookie', reviewer.cookie).send({}).expect(200);
    return { who, shop };
  }

  const settings = (cookie: string) => http().get('/v1/seller/delivery').set('Cookie', cookie);
  const put = (cookie: string, what: 'zones' | 'pickup' | 'pause', body: unknown) => http().put(`/v1/seller/delivery/${what}`).set('Cookie', cookie).send(body as object);
  const stored = async (storeId: string) => ({
    zones: await prisma.deliveryZone.findMany({ where: { storeId }, orderBy: { position: 'asc' }, select: { districts: true, feeXaf: true } }),
    hours: await prisma.pickupHours.count({ where: { storeId } }),
    store: await prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { pickupNote: true, ordersPausedUntil: true } }),
  });

  async function cleanUp(): Promise<void> {
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    const shops = await prisma.store.findMany({ where: { ownerId: { in: userIds } }, select: { id: true } });
    const shopIds = shops.map((s) => s.id);
    await prisma.listing.deleteMany({ where: { storeId: { in: shopIds } } });
    await prisma.book.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.auditEntry.deleteMany({ where: { subjectId: { in: [...shopIds, ...userIds] } } });
    await prisma.store.deleteMany({ where: { id: { in: shopIds } } });
    await prisma.phoneVerification.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }

  /** A book with one copy in stock at `shop`. */
  async function copyAt(shop: Shop, label: string): Promise<string> {
    const slug = `${PREFIX}${label}-${randomUUID().slice(0, 6)}`;
    const book = await createWork(prisma, { slug, title: `Livre ${label}`, author: 'Test' });
    books.push(book.id);
    await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf: 5000, condition: 'NEW', quantity: 2 } });
    return slug;
  }
  const offerOf = async (slug: string) => (await http().get(`/v1/books/${slug}`).expect(200)).body.offers[0];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    await cleanUp();
    reviewer = await account('reviewer', 'ADMIN');
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
  });

  it('owner saves zones, read back in order', async () => {
    const { who, shop } = await seller('zones');
    // A new shop: no zone, its address for pickup, no hours, no pause.
    expect((await settings(who.cookie).expect(200)).body).toEqual({ zones: [], address: PROFILE.address, district: 'Bastos', city: 'YAOUNDE', pickupNote: null, hours: [], pause: null });

    const saved = await put(who.cookie, 'zones', { zones: [NEAR, REST] }).expect(200);
    expect(saved.body.zones).toEqual([NEAR, REST]);
    expect((await settings(who.cookie).expect(200)).body.zones).toEqual([NEAR, REST]);

    // The whole list is replaced: reversed, then one.
    await put(who.cookie, 'zones', { zones: [REST, NEAR] }).expect(200);
    expect((await settings(who.cookie).expect(200)).body.zones).toEqual([REST, NEAR]);
    await put(who.cookie, 'zones', { zones: [{ ...NEAR, districts: [' Bastos  '] }] }).expect(200);
    expect((await stored(shop.id)).zones).toEqual([{ districts: ['Bastos'], feeXaf: 1000 }]);
    // Empty: pickup only.
    await put(who.cookie, 'zones', { zones: [] }).expect(200);
    expect((await stored(shop.id)).zones).toEqual([]);
  });

  it('zones saved without carrier, read back in order; carrier in the body is 400', async () => {
    const { who, shop } = await seller('nocarrier');
    // « Bastos, Nlongkak · Demain · 1 000 F » and « Reste de Yaoundé · Sous 48 h · 2 000 F » (story 07-08).
    const near = { ...NEAR, districts: ['Bastos', 'Nlongkak'] };
    await put(who.cookie, 'zones', { zones: [near, REST] }).expect(200);
    const read = (await settings(who.cookie).expect(200)).body.zones as Array<Record<string, unknown>>;
    expect(read).toEqual([near, REST]);
    for (const zone of read) {
      expect(zone).not.toHaveProperty('carrier');
      expect(zone).not.toHaveProperty('carrierName');
    }
    const before = await stored(shop.id);
    // The shop delivers itself: a body that still names a carrier is refused, never ignored.
    for (const extra of [{ carrier: 'SELLER' }, { carrier: 'PARTNER', carrierName: 'Yango Delivery' }, { carrierName: 'Serge' }]) {
      const res = await put(who.cookie, 'zones', { zones: [{ ...near, ...extra }] }).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    expect(await stored(shop.id)).toEqual(before);
  });

  it('pickup note and weekly hours; a pause saved, read, lifted', async () => {
    const { who, shop } = await seller('pickup');
    const res = await put(who.cookie, 'pickup', { note: '  en face de la pharmacie,   à l’étage ', hours: WEEK }).expect(200);
    expect(res.body).toMatchObject({ pickupNote: 'en face de la pharmacie, à l’étage', hours: WEEK });
    await put(who.cookie, 'pickup', { note: '', hours: [] }).expect(200);
    expect(await stored(shop.id)).toMatchObject({ hours: 0, store: { pickupNote: null } });

    const pause = { from: doualaDate(1), until: doualaDate(3), note: 'Inventaire' };
    expect((await put(who.cookie, 'pause', { pause }).expect(200)).body.pause).toEqual(pause);
    expect((await settings(who.cookie).expect(200)).body.pause).toEqual(pause);
    expect((await put(who.cookie, 'pause', { pause: null }).expect(200)).body.pause).toBeNull();
    expect((await stored(shop.id)).store.ordersPausedUntil).toBeNull();
  });

  it('other owner, reader, unapproved shop 403; no session 401', async () => {
    const a = await seller('owner-a');
    const b = await seller('owner-b');
    await put(a.who.cookie, 'zones', { zones: [NEAR] }).expect(200);
    const before = await stored(a.shop.id);

    // B writes only its own shop: no field names another (unknown fields are refused).
    expect((await put(b.who.cookie, 'zones', { zones: [REST], storeId: a.shop.id }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    await put(b.who.cookie, 'zones', { zones: [REST] }).expect(200);
    expect(await stored(a.shop.id)).toEqual(before);
    expect((await settings(b.who.cookie).expect(200)).body.zones).toEqual([REST]);

    const writes = [
      ['zones', { zones: [REST] }],
      ['pickup', { note: 'x', hours: WEEK }],
      ['pause', { pause: { from: doualaDate(), until: doualaDate(1), note: null } }],
    ] as const;

    const reader = await account('reader');
    await settings(reader.cookie).expect(403);
    for (const [what, body] of writes) await put(reader.cookie, what, body).expect(403);

    // A shop under review, and one whose approval was taken away (its owner still a SELLER): 403, nothing written.
    const pendingOwner = await account('pending', 'SELLER');
    const pending = await applied(pendingOwner, 'pending');
    await prisma.store.update({ where: { id: a.shop.id }, data: { status: 'CHANGES_REQUESTED' } });
    for (const [who, shop] of [
      [pendingOwner, pending],
      [a.who, a.shop],
    ] as const) {
      const was = await stored(shop.id);
      const refusal = (await settings(who.cookie).expect(403)).body.error;
      expect(refusal.code).toBe('SHOP_NOT_APPROVED');
      // The message speaks of delivery settings, not of selling books (review 07-03 P3).
      expect(refusal.message).toMatch(/livraison/);
      expect(refusal.message).not.toMatch(/mettre des livres en vente/);
      for (const [what, body] of writes) expect((await put(who.cookie, what, body).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
      expect(await stored(shop.id)).toEqual(was);
    }

    await http().get('/v1/seller/delivery').expect(401);
    for (const [what, body] of writes) await http().put(`/v1/seller/delivery/${what}`).send(body).expect(401);
  });

  it('fee, districts and zone count bounds', async () => {
    const { who, shop } = await seller('bounds');
    await put(who.cookie, 'zones', { zones: [NEAR] }).expect(200);
    const before = await stored(shop.id);
    const refused = async (zones: unknown[], code = 'VALIDATION_FAILED') => {
      const res = await put(who.cookie, 'zones', { zones }).expect(400);
      expect(res.body.error.code).toBe(code);
      expect(res.body.error.message).toMatch(/[éèàùâêîôûç’]|invalides|quartier/i);
    };
    await refused([{ ...NEAR, feeXaf: -1 }]);
    await refused([{ ...NEAR, feeXaf: 50_001 }]);
    await refused([{ ...NEAR, feeXaf: 999.5 }]);
    await refused([{ ...NEAR, districts: [] }]);
    await refused([{ ...NEAR, districts: Array.from({ length: 31 }, (_, i) => `Quartier ${i}`) }]);
    await refused([{ ...NEAR, districts: ['x'.repeat(41)] }]);
    await refused([{ ...NEAR, districts: ['   '] }]);
    await refused([{ ...REST, districts: ['Bastos'] }]);
    await refused([{ ...NEAR, delay: 'NEXT_WEEK' }]);
    await refused(Array.from({ length: 13 }, (_, i) => ({ ...NEAR, districts: [`Quartier ${i}`] })));
    // A district in two zones, case and accents aside; the rest of a city twice.
    await refused([NEAR, { ...NEAR, districts: ['étoa-méki'], feeXaf: 1500 }], 'DISTRICT_TWICE');
    await refused([REST, { ...REST, feeXaf: 3000 }], 'DISTRICT_TWICE');
    expect(await stored(shop.id)).toEqual(before);

    // Exactly at the bounds: 12 zones, 30 districts, 0 F and 50 000 F.
    const twelve = Array.from({ length: 12 }, (_, i) => ({ ...NEAR, districts: [`Quartier ${i}`], feeXaf: i === 0 ? 0 : 50_000 }));
    twelve[1] = { ...NEAR, districts: Array.from({ length: 30 }, (_, i) => `Lieu ${i}`), feeXaf: 50_000 };
    await put(who.cookie, 'zones', { zones: twelve }).expect(200);

    // Hours: a day twice, closing before opening or past midnight; a pause backwards, past or too far.
    for (const hours of [
      [WEEK[0], WEEK[0]],
      [{ weekday: 1, opensAt: 600, closesAt: 600 }],
      [{ weekday: 1, opensAt: 1200, closesAt: 1500 }],
      [{ weekday: 8, opensAt: 540, closesAt: 600 }],
    ])
      expect((await put(who.cookie, 'pickup', { note: null, hours }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    for (const pause of [
      { from: doualaDate(3), until: doualaDate(1), note: null },
      { from: doualaDate(-5), until: doualaDate(-1), note: null },
      { from: doualaDate(), until: doualaDate(61), note: null },
      { from: '2026-02-30', until: doualaDate(1), note: null },
    ])
      expect((await put(who.cookie, 'pause', { pause }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    await put(who.cookie, 'pause', { pause: { from: doualaDate(), until: doualaDate(60), note: null } }).expect(200);
  });

  it('book page: « Recevoir » from the shop’s zones; pickup only without; a pause today', async () => {
    const { who, shop } = await seller('book');
    const slug = await copyAt(shop, 'recevoir');

    // No zone: pickup alone, at the shop's address.
    expect((await offerOf(slug)).handover).toEqual({ deliveryFromXaf: null, pickup: true, zones: [], grid: { districts: [], rests: [] }, pickupAddress: PROFILE.address, pickupNote: null, pausedUntil: null });

    await put(who.cookie, 'zones', { zones: [REST, NEAR] }).expect(200);
    await put(who.cookie, 'pickup', { note: 'à l’étage', hours: WEEK }).expect(200);
    const handover = (await offerOf(slug)).handover;
    expect(handover).toMatchObject({ deliveryFromXaf: 1000, pickup: true, pickupNote: 'à l’étage', pausedUntil: null });
    // Every zone in the shop's order, and no carrier (story 07-08).
    expect(handover.zones.map((z: { feeXaf: number }) => z.feeXaf)).toEqual([2000, 1000]);
    expect(JSON.stringify(handover)).not.toMatch(/carrier|partner/i);

    // A pause to come is no pause yet; one covering today is.
    await put(who.cookie, 'pause', { pause: { from: doualaDate(1), until: doualaDate(3), note: null } }).expect(200);
    expect((await offerOf(slug)).handover.pausedUntil).toBeNull();
    await put(who.cookie, 'pause', { pause: { from: doualaDate(-1), until: doualaDate(1), note: null } }).expect(200);
    expect((await offerOf(slug)).handover.pausedUntil).toBe(doualaDate(1));
  });

  it('two saves at once by the same owner: every one 200, never a 500, the shop left whole (review 07-03 P2)', async () => {
    const { who, shop } = await seller('twice');
    const pause = { from: doualaDate(1), until: doualaDate(2), note: null };
    for (let round = 0; round < 3; round++) {
      // Two of each write at once (double click, two tabs), then all three kinds together.
      for (const pair of [
        [put(who.cookie, 'zones', { zones: [NEAR, REST] }), put(who.cookie, 'zones', { zones: [REST] })],
        [put(who.cookie, 'pickup', { note: 'a', hours: WEEK }), put(who.cookie, 'pickup', { note: 'b', hours: WEEK.slice(0, 2) })],
        [put(who.cookie, 'pause', { pause }), put(who.cookie, 'pause', { pause: null })],
        [put(who.cookie, 'zones', { zones: [NEAR] }), put(who.cookie, 'pickup', { note: 'c', hours: WEEK }), put(who.cookie, 'pause', { pause })],
      ])
        expect((await Promise.all(pair)).map((res) => res.status)).toEqual(pair.map(() => 200));
    }
    // The last save is whole: never the rows of two saves mixed.
    expect((await stored(shop.id)).zones).toEqual([{ districts: NEAR.districts, feeXaf: 1000 }]);
    expect(await prisma.pickupHours.count({ where: { storeId: shop.id } })).toBe(WEEK.length);
  });

  it('deliveryOptions: an approved shop’s modes, pickup slots and pause at a fixed now; null for a shop not approved', async () => {
    const { who, shop } = await seller('options');
    await put(who.cookie, 'zones', { zones: [NEAR, REST] }).expect(200);
    await put(who.cookie, 'pickup', { note: 'à l’étage', hours: WEEK }).expect(200);
    const friday = new Date('2026-12-11T16:30:00Z'); // 17 h 30 in Douala

    const options = await deliveryOptions(prisma, shop.id, friday);
    expect(options).toEqual({
      zones: [
        { position: 0, districts: NEAR.districts, restOfCity: false, city: 'YAOUNDE', delay: 'NEXT_DAY', feeXaf: 1000 },
        { position: 1, districts: [], restOfCity: true, city: 'YAOUNDE', delay: 'WITHIN_48H', feeXaf: 2000 },
      ],
      // The price of each district, by name (story 07-08).
      grid: {
        districts: [
          { district: 'Bastos', city: 'YAOUNDE', delay: 'NEXT_DAY', feeXaf: 1000 },
          { district: 'Etoa-Meki', city: 'YAOUNDE', delay: 'NEXT_DAY', feeXaf: 1000 },
          { district: 'Nlongkak', city: 'YAOUNDE', delay: 'NEXT_DAY', feeXaf: 1000 },
        ],
        rests: [{ city: 'YAOUNDE', delay: 'WITHIN_48H', feeXaf: 2000 }],
      },
      pickup: {
        address: PROFILE.address,
        district: 'Bastos',
        city: 'YAOUNDE',
        note: 'à l’étage',
        slots: [
          { date: '2026-12-11', weekday: 5, today: true, from: 1050, to: 1140 },
          { date: '2026-12-12', weekday: 6, today: false, from: 540, to: 720 },
          { date: '2026-12-12', weekday: 6, today: false, from: 720, to: 900 },
        ],
      },
      paused: null,
    });
    // Never the deliverer's name.
    expect(JSON.stringify(options)).not.toMatch(/Serge|Yango/);

    // A pause covering that Friday (its last day included); one to come is none yet.
    const day = (d: string) => new Date(`${d}T00:00:00Z`);
    await prisma.store.update({ where: { id: shop.id }, data: { ordersPausedFrom: day('2026-12-10'), ordersPausedUntil: day('2026-12-11'), ordersPausedNote: 'Inventaire' } });
    expect((await deliveryOptions(prisma, shop.id, friday))?.paused).toEqual({ from: '2026-12-10', until: '2026-12-11', note: 'Inventaire' });
    await prisma.store.update({ where: { id: shop.id }, data: { ordersPausedFrom: day('2026-12-12'), ordersPausedUntil: day('2026-12-14') } });
    expect((await deliveryOptions(prisma, shop.id, friday))?.paused).toBeNull();

    // A shop under review, or one whose approval was taken away: no modes at all.
    const pendingOwner = await account('options-pending', 'SELLER');
    const pending = await applied(pendingOwner, 'options-pending');
    expect(await deliveryOptions(prisma, pending.id, friday)).toBeNull();
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'CHANGES_REQUESTED' } });
    expect(await deliveryOptions(prisma, shop.id, friday)).toBeNull();
  });
});
