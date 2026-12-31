import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AuditService } from '../src/audit/public/index.js';
import { MailSender } from '../src/common/mail/mail-sender.js';
import { Pricing } from '../src/pricing/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartKeyOfView, cartWorld } from './fixtures/cart-world.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { FakeMailSender } from './identity/account-email-helpers.js';

/**
 * Story 08-12: the rates of « Frais de service » set in the guichet. The env gives 10 % + 3 %, all on
 * the reader (vitest.config.e2e.ts). `PricingSetting` is one table for the whole database, so it is
 * emptied before and after each test: no other file may see a row of this one.
 */
const PREFIX = 'pricing-settings-e2e-';
const URL_ADMIN = '/v1/admin/settings/pricing';
const REASON = 'tarif pilote';

type Rates = { commissionRateBps: number; providerFeeBps: number; buyerShareBps: number };
const ENV: Rates = { commissionRateBps: 1000, providerFeeBps: 300, buyerShareBps: 10_000 };
/** AC 2's rates: 8 % + 3 %, half on the reader. */
const PILOT: Rates = { commissionRateBps: 800, providerFeeBps: 300, buyerShareBps: 5000 };

describe('the rates set in the guichet (story 08-12)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const mail = new FakeMailSender();
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MailSender).useValue(mail).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  /** Lets a held call go: by the test, or after it when an expectation failed first. */
  let letGo = () => {};

  async function empty(): Promise<void> {
    await prisma.auditEntry.deleteMany({ where: { subjectType: 'PricingSetting' } });
    await prisma.pricingSetting.deleteMany();
  }

  beforeEach(empty);
  afterEach(async () => {
    letGo();
    vi.restoreAllMocks();
    await empty();
  });

  afterAll(async () => {
    const orders = await prisma.order.findMany({ where: { store: { slug: { startsWith: PREFIX } } }, select: { id: true } });
    await prisma.auditEntry.deleteMany({ where: { subjectType: 'Order', subjectId: { in: orders.map((o) => o.id) } } });
    await world.cleanUp();
    await app.close();
  });

  async function admin(label: string, name?: string) {
    const account = await world.reader(label);
    await prisma.user.update({ where: { id: account.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date(), ...(name && { name }) } });
    await proveSecondFactor(prisma, account.id);
    return account;
  }

  type Who = { cookie: string };
  const read = async (who: Who) => (await http().get(URL_ADMIN).set('Cookie', who.cookie).expect(200)).body;
  const put = (who: Who, body: object) => http().put(URL_ADMIN).set('Cookie', who.cookie).send(body);
  const change = (who: Who, rates: Rates, basedOnId: string | null, reason = REASON) => put(who, { ...rates, reason, basedOnId });
  const shopRate = async () => (await http().get('/v1/pricing').expect(200)).body;
  const rows = () => prisma.pricingSetting.findMany({ orderBy: { position: 'asc' } });
  const lines = () => prisma.auditEntry.findMany({ where: { action: 'PRICING_CHANGED' }, orderBy: { createdAt: 'asc' } });
  const nothingSaved = async () => {
    expect(await rows()).toEqual([]);
    expect(await lines()).toEqual([]);
  };

  /** A reader with 13 000 F of books of a new shop in her cart. */
  async function aicha(label: string) {
    const owner = await world.reader(`owner-${label}`);
    await prisma.user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() } });
    const shop = await world.shop('Page 237');
    await prisma.store.update({ where: { id: shop.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id } });
    const reader = await world.reader(label);
    for (const price of [7500, 5500]) {
      const copy = await world.copy(shop.id, 1, price);
      await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    }
    return { reader, shop };
  }

  /** The body of a pickup « Payer »: what the page shows now. */
  async function bodyOf(cookie: string) {
    const view = (await http().get('/v1/checkout').set('Cookie', cookie).expect(200)).body;
    return {
      idempotencyKey: randomUUID(),
      mode: 'CUSTOMER_PICKUP',
      feeXaf: 0,
      booksXaf: view.cart.booksXaf,
      cartKey: cartKeyOfView(view.cart),
      serviceFeeXaf: view.cart.serviceFeeXaf,
      acceptTerms: true,
      pickupSlot: view.options.pickup.slots[0].key,
      recipient: { name: 'Aïcha N.', phone: '6 90 12 34 56' },
    };
  }
  const order = (cookie: string, body: object) => http().post('/v1/orders').set('Cookie', cookie).send(body);
  const rowOf = (ref: string) => prisma.order.findUniqueOrThrow({ where: { ref } });
  const feesOf = async (ref: string) => {
    const { commissionRateBps, providerFeeBps, buyerShareBps, buyerFeeXaf, shopFeeXaf, totalXaf } = await rowOf(ref);
    return { commissionRateBps, providerFeeBps, buyerShareBps, buyerFeeXaf, shopFeeXaf, totalXaf };
  };

  /** Holds the next call of `method` until `release`: before it runs, or after it answered. */
  function hold<T extends object>(target: T, method: keyof T & string, when: 'before' | 'after') {
    let entered = () => {};
    const inside = new Promise<void>((resolve) => (entered = resolve));
    const released = new Promise<void>((resolve) => (letGo = resolve));
    const original = (target[method] as (...args: unknown[]) => Promise<unknown>).bind(target);
    vi.spyOn(target, method as never).mockImplementationOnce((async (...args: unknown[]) => {
      if (when === 'before') {
        entered();
        await released;
        return original(...args);
      }
      const result = await original(...args);
      entered();
      await released;
      return result;
    }) as never);
    return { inside, release: () => letGo() };
  }

  it('AC 1: no change saved: the env values, « DEFAULT », the example on 10 000 F, an empty history', async () => {
    const owner = await admin('default');
    expect(await read(owner)).toEqual({
      id: null,
      source: 'DEFAULT',
      changedAt: null,
      ...ENV,
      example: { booksXaf: 10_000, readerPaysXaf: 11_300, shopReceivesXaf: 10_000, commissionXaf: 1000, providerFeeXaf: 300 },
      history: [],
    });
    expect(await shopRate()).toEqual({ shopRateBps: 0 });
    await nothingSaved();
  });

  it('AC 2: 8 %, 3 %, 50 %: one row, one journal line, « Vous », the next order at 715 F each; the one before keeps its own', async () => {
    const owner = await admin('pilot');
    const early = await aicha('early');
    const before = (await order(early.reader.cookie, await bodyOf(early.reader.cookie)).expect(201)).body.ref;
    const written = await feesOf(before);
    expect(written).toEqual({ ...ENV, buyerFeeXaf: 1690, shopFeeXaf: 0, totalXaf: 14_690 });

    const saved = (await change(owner, PILOT, null, '  tarif    pilote ').expect(200)).body;
    const [row] = await rows();
    expect(await rows()).toHaveLength(1);
    expect(row).toMatchObject({ position: 1, ...PILOT, reason: REASON, createdById: owner.id });
    expect(saved).toEqual(await read(owner));
    expect(saved).toEqual({
      id: row!.id,
      source: 'SETTING',
      changedAt: row!.createdAt.toISOString(),
      ...PILOT,
      example: { booksXaf: 10_000, readerPaysXaf: 10_550, shopReceivesXaf: 9450, commissionXaf: 800, providerFeeXaf: 300 },
      history: [{ id: row!.id, ...PILOT, reason: REASON, actor: { type: 'you', name: null }, createdAt: row!.createdAt.toISOString() }],
    });
    expect(await lines()).toEqual([expect.objectContaining({ actorId: owner.id, subjectType: 'PricingSetting', subjectId: row!.id, reason: REASON, before: ENV, after: PILOT })]);

    const journal = (await http().get('/v1/admin/journal').query({ kind: 'settings', subject: row!.id }).set('Cookie', owner.cookie).expect(200)).body.items;
    expect(journal).toEqual([expect.objectContaining({ action: 'PRICING_CHANGED', kind: 'settings', subject: { type: 'setting', id: row!.id, name: null, openable: false } })]);
    expect(journal[0].changes).toEqual(
      expect.arrayContaining([
        { field: 'commissionRateBps', before: '1000', after: '800' },
        { field: 'providerFeeBps', before: '300', after: '300' },
        { field: 'buyerShareBps', before: '10000', after: '5000' },
      ]),
    );

    const late = await aicha('late');
    expect((await http().get('/v1/cart').set('Cookie', late.reader.cookie).expect(200)).body.serviceFeeXaf).toBe(715);
    const after = (await order(late.reader.cookie, await bodyOf(late.reader.cookie)).expect(201)).body.ref;
    expect(await feesOf(after)).toEqual({ ...PILOT, buyerFeeXaf: 715, shopFeeXaf: 715, totalXaf: 13_715 });
    expect(await feesOf(before)).toEqual(written);
    expect(await shopRate()).toEqual({ shopRateBps: 550 });
  });

  it('the example and the public rate of the spec’s table; a rate and a fee at 0 are allowed', async () => {
    const owner = await admin('table');
    let id: string | null = null;
    const table: Array<[Rates, number, number, number, number, number]> = [
      [{ ...ENV, buyerShareBps: 5000 }, 10_650, 9350, 1000, 300, 650],
      [PILOT, 10_550, 9450, 800, 300, 550],
      [{ ...ENV, providerFeeBps: 0 }, 11_000, 10_000, 1000, 0, 0],
      [{ commissionRateBps: 0, providerFeeBps: 0, buyerShareBps: 0 }, 10_000, 10_000, 0, 0, 0],
      // 10,1 % at 95 %: 50,5 basis points, half up.
      [{ commissionRateBps: 1000, providerFeeBps: 10, buyerShareBps: 9500 }, 10_960, 9950, 1000, 10, 51],
    ];
    for (const [rates, readerPaysXaf, shopReceivesXaf, commissionXaf, providerFeeXaf, shopRateBps] of table) {
      const saved: { id: string; example: unknown } = (await change(owner, rates, id).expect(200)).body;
      id = saved.id;
      expect(saved.example).toEqual({ booksXaf: 10_000, readerPaysXaf, shopReceivesXaf, commissionXaf, providerFeeXaf });
      expect(await shopRate()).toEqual({ shopRateBps });
    }
    expect((await rows()).map((row) => row.position)).toEqual([1, 2, 3, 4, 5]);
  });

  it.each<[string, Record<string, unknown>]>([
    ['a commission of 30.5 %', { commissionRateBps: 3050 }],
    ['a commission of 7.3 %', { commissionRateBps: 730 }],
    ['a negative commission', { commissionRateBps: -50 }],
    ['a provider’s fee of 15.1 %', { providerFeeBps: 1510 }],
    ['a provider’s fee of 2.55 %', { providerFeeBps: 255 }],
    ['a share of 52 %', { buyerShareBps: 5200 }],
    ['a share above 100 %', { buyerShareBps: 10_500 }],
    ['a rate with decimals', { commissionRateBps: 800.5 }],
    ['a rate as text', { commissionRateBps: '800' }],
    ['a rate left out', { providerFeeBps: undefined }],
    ['a reason of 9 characters', { reason: 'x'.repeat(9) }],
    ['a reason of 301 characters', { reason: 'x'.repeat(301) }],
    ['a reason of spaces', { reason: ' '.repeat(20) }],
    ['a reason with an invisible character', { reason: 'tarif\u200Bpilote 2' }],
    ['no `basedOnId`', { basedOnId: undefined }],
    ['a `basedOnId` that is no id', { basedOnId: 'now' }],
    ['a field of its own', { position: 7 }],
  ])('AC 3: %s is refused (400), with no row and no line', async (_, extra) => {
    const owner = await admin('refused');
    const refused = await put(owner, { ...PILOT, reason: REASON, basedOnId: null, ...extra }).expect(400);
    expect(refused.body.error.code).toBe('VALIDATION_FAILED');
    await nothingSaved();
  });

  it('AC 3: the same three values, from the env or from a row, are 409 PRICING_UNCHANGED, with no row and no line', async () => {
    const owner = await admin('same');
    expect((await change(owner, ENV, null).expect(409)).body.error.code).toBe('PRICING_UNCHANGED');
    await nothingSaved();
    const { id } = (await change(owner, PILOT, null).expect(200)).body;
    expect((await change(owner, PILOT, id, 'une autre raison').expect(409)).body.error.code).toBe('PRICING_UNCHANGED');
    expect(await rows()).toHaveLength(1);
    expect(await lines()).toHaveLength(1);
  });

  it('AC 4: two forms opened on the same rates, saved one after the other: the second is 409 PRICING_STALE with the rates of now', async () => {
    const first = await admin('first');
    const second = await admin('second', 'Joël Tchoumi');
    const { id } = (await change(first, PILOT, null).expect(200)).body;
    const stale = (await change(second, { ...ENV, commissionRateBps: 1500 }, null).expect(409)).body.error;
    expect(stale.code).toBe('PRICING_STALE');
    expect(stale.details).toEqual(await read(second));
    expect(stale.details).toMatchObject({ id, ...PILOT });
    // The answer of a save lost, saved again: stale too, and the rates of now are the ones wanted.
    const again = (await change(first, PILOT, null).expect(409)).body.error;
    expect(again).toMatchObject({ code: 'PRICING_STALE', details: { id, ...PILOT } });
    // An unknown id is stale too, never accepted.
    expect((await change(first, ENV, randomUUID()).expect(409)).body.error.code).toBe('PRICING_STALE');
    expect(await rows()).toHaveLength(1);
    expect(await lines()).toHaveLength(1);
  });

  it.each<[string, boolean]>([
    ['from the env values', false],
    ['from a row', true],
  ])('AC 4: two saves at the same moment, %s: one succeeds, the other is 409 PRICING_STALE', async (_, fromRow) => {
    const first = await admin('same-time-a');
    const second = await admin('same-time-b');
    const basedOnId: string | null = fromRow ? (await change(first, { ...ENV, commissionRateBps: 500 }, null).expect(200)).body.id : null;
    const saved = (await rows()).length;
    // The first is held inside its transaction, its row written and its journal line too.
    const held = hold(app.get(AuditService), 'record', 'after');
    const a = change(first, PILOT, basedOnId).then((answer) => answer);
    await held.inside;
    const b = change(second, { ...ENV, commissionRateBps: 1500 }, basedOnId).then((answer) => answer);
    await vi.waitFor(async () => {
      const [row] = await prisma.$queryRaw<[{ n: number }]>`SELECT count(*)::int AS "n" FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      expect(row.n).toBe(1);
    }, { timeout: 4000 });
    held.release();
    const [one, two] = await Promise.all([a, b]);
    expect(one.status).toBe(200);
    expect(two.status).toBe(409);
    expect(two.body.error).toMatchObject({ code: 'PRICING_STALE', details: PILOT });
    expect((await rows()).length).toBe(saved + 1);
    expect((await lines()).length).toBe(saved + 1);
  });

  it('AC 2: the change fails once the journal line is written: neither the row nor the line stays', async () => {
    const owner = await admin('undone');
    const audit = app.get(AuditService);
    const record = audit.record.bind(audit);
    const written = vi.spyOn(audit, 'record').mockImplementationOnce(async (...args) => {
      await record(...args);
      throw new Error('after the journal line');
    });
    await change(owner, PILOT, null).expect(500);
    expect(written).toHaveBeenCalledOnce();
    await nothingSaved();
  });

  it('AC 5: a change saved after the order read its rates: the order has the three old ones', async () => {
    const owner = await admin('during');
    const { reader } = await aicha('during');
    const body = await bodyOf(reader.cookie);
    const held = hold(app.get(Pricing), 'current', 'after');
    const placing = order(reader.cookie, body).then((answer) => answer);
    await held.inside;
    await change(owner, { commissionRateBps: 500, providerFeeBps: 100, buyerShareBps: 5000 }, null).expect(200);
    held.release();
    const made = await placing;
    expect(made.status).toBe(201);
    expect(await feesOf(made.body.ref)).toEqual({ ...ENV, buyerFeeXaf: 1690, shopFeeXaf: 0, totalXaf: 14_690 });
  });

  it('AC 5: a change saved before the order reads its rates: the reader who saw the old fee gets 409 SERVICE_FEE_CHANGED, then the three new ones', async () => {
    const owner = await admin('before-read');
    const { reader } = await aicha('before-read');
    const body = await bodyOf(reader.cookie);
    expect(body.serviceFeeXaf).toBe(1690);
    const held = hold(app.get(Pricing), 'current', 'before');
    const placing = order(reader.cookie, body).then((answer) => answer);
    await held.inside;
    await change(owner, PILOT, null).expect(200);
    held.release();
    const refused = await placing;
    expect(refused.status).toBe(409);
    expect(refused.body.error).toMatchObject({ code: 'SERVICE_FEE_CHANGED', details: { serviceFeeXaf: 715 } });
    expect(await prisma.order.count({ where: { buyerId: reader.id } })).toBe(0);
    const made = await order(reader.cookie, { ...body, serviceFeeXaf: 715 }).expect(201);
    expect(await feesOf(made.body.ref)).toEqual({ ...PILOT, buyerFeeXaf: 715, shopFeeXaf: 715, totalXaf: 13_715 });
  });

  it('the current rates are those of the highest `position`, whatever `createdAt` says', async () => {
    const owner = await admin('order-of-rows');
    await prisma.pricingSetting.create({ data: { position: 1, ...ENV, reason: 'premier changement', createdById: owner.id, createdAt: new Date('2026-12-31T12:00:00Z') } });
    await prisma.pricingSetting.create({ data: { position: 2, ...PILOT, reason: 'second changement', createdById: owner.id, createdAt: new Date('2026-12-30T12:00:00Z') } });
    expect(await app.get(Pricing).current(prisma)).toEqual(PILOT);
  });

  it('an order reads its rates on its own transaction', async () => {
    const { reader } = await aicha('own-transaction');
    const body = await bodyOf(reader.cookie);
    const current = vi.spyOn(app.get(Pricing), 'current');
    await order(reader.cookie, body).expect(201);
    expect(current).toHaveBeenCalledOnce();
    expect(current.mock.calls[0]![0]).not.toBe(prisma);
  });

  it('the rates cannot be read: « Payer » is 500 with no order, never the env values in their place', async () => {
    const { reader } = await aicha('unreadable');
    const body = await bodyOf(reader.cookie);
    const pricing = app.get(Pricing);
    const current = pricing.current.bind(pricing);
    // The real `current`, on a client whose table cannot be read: the order's transaction itself
    // stays usable, so only `current` can refuse it.
    const read = vi.fn(async () => {
      throw new Error('PricingSetting unreadable');
    });
    vi.spyOn(pricing, 'current').mockImplementation(() => current({ pricingSetting: { findFirst: read } } as never));
    await order(reader.cookie, body).expect(500);
    expect(read).toHaveBeenCalledOnce();
    expect(await prisma.order.count({ where: { buyerId: reader.id } })).toBe(0);
  });

  it('AC 6: a reader, a seller and a visitor get 404; an admin without the second factor 403', async () => {
    const reader = await world.reader('plain');
    const seller = await world.reader('seller');
    await prisma.user.update({ where: { id: seller.id }, data: { role: 'SELLER' } });
    for (const cookie of [reader.cookie, seller.cookie, '']) {
      await http().get(URL_ADMIN).set('Cookie', cookie).expect(404);
      await put({ cookie }, { ...PILOT, reason: REASON, basedOnId: null }).expect(404);
    }
    const unproven = await world.reader('unproven');
    await prisma.user.update({ where: { id: unproven.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
    expect((await http().get(URL_ADMIN).set('Cookie', unproven.cookie).expect(403)).body.error.code).toBe('SECOND_FACTOR_REQUIRED');
    expect((await change(unproven, PILOT, null).expect(403)).body.error.code).toBe('SECOND_FACTOR_REQUIRED');
    await nothingSaved();
  });

  it('the history: the last 20, newest first, by « Vous », a first name and initial, or « deleted »', async () => {
    const owner = await admin('history');
    const other = await admin('other', 'Joël Tchoumi');
    const gone = await admin('gone');
    await prisma.user.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });
    for (let position = 1; position <= 22; position++) {
      const createdById = position === 22 ? owner.id : position === 21 ? other.id : gone.id;
      await prisma.pricingSetting.create({ data: { position, ...ENV, commissionRateBps: (position % 2) * 50, reason: `changement ${position}`, createdById } });
    }
    const { history, id } = await read(owner);
    expect(history.map((line: { reason: string }) => line.reason)).toEqual(Array.from({ length: 20 }, (_, index) => `changement ${22 - index}`));
    expect(history[0]).toMatchObject({ id, actor: { type: 'you', name: null } });
    expect(history[1].actor).toEqual({ type: 'account', name: 'Joël T.' });
    expect(history[2].actor).toEqual({ type: 'deleted', name: null });
  });

  it('AC 8: a bad env value stops the API, a saved change notwithstanding', async () => {
    const owner = await admin('bad-env');
    await change(owner, PILOT, null).expect(200);
    const kept = process.env.COMMISSION_RATE_BPS;
    process.env.COMMISSION_RATE_BPS = '1030';
    try {
      await expect(Test.createTestingModule({ imports: [AppModule] }).compile()).rejects.toThrow(/COMMISSION_RATE_BPS/);
    } finally {
      process.env.COMMISSION_RATE_BPS = kept;
    }
  });
});
