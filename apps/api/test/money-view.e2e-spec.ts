import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { vi } from 'vitest';
import { configureApp } from '../src/app.setup.js';
import { MailSender } from '../src/common/mail/mail-sender.js';
import { credit, debit, Ledger, type LedgerLine, totals } from '../src/ledger/public/index.js';
import { PAYMENT_PROVIDER, type PaymentProvider, ProviderUnreachable, Reconciliation } from '../src/payments/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { FakeMailSender } from './identity/account-email-helpers.js';

/*
 * « Argent » (story 08-09): who may read it, its totals against the ledger's, its shops, and the
 * comparison the owner asks for.
 */

// Every order here signs in its own reader and shop: a fast machine passes 120 requests a minute, and the global throttler would answer 429.
const throttleLimit = process.env.THROTTLE_LIMIT;
process.env.THROTTLE_LIMIT = '1000000';
const { AppModule } = await import('../src/app.module.js');
if (throttleLimit === undefined) delete process.env.THROTTLE_LIMIT;
else process.env.THROTTLE_LIMIT = throttleLimit;

const PREFIX = 'money-view-e2e-';

describe('« Argent » (story 08-09)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let reconciliation: Reconciliation;
  let ledger: Ledger;
  const mails = new FakeMailSender();
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  let admin: { id: string; cookie: string };
  /** One order a shop: a line of the ledger must name real ones. */
  const shops: { orderId: string; storeId: string; name: string }[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MailSender).useValue(mails).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    reconciliation = app.get(Reconciliation);
    ledger = app.get(Ledger);
    reconciliation.pauses.byHandMs = 0;
    admin = await world.reader('admin');
    await prisma.user.update({ where: { id: admin.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
    await proveSecondFactor(prisma, admin.id);
    // Lowercase: a label goes into an email address.
    for (const label of ['a', 'b', 'c']) shops.push(await shopWithOrder(label));
  });

  async function shopWithOrder(label: string) {
    const name = `Boutique ${label.toUpperCase()}`;
    const store = await world.shop(name);
    const reader = await world.reader(`buyer-${label}`);
    const copy = await world.copy(store.id, 1, 13_000);
    await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    const { body } = await world.orderPickup(reader.cookie).expect(201);
    const { id } = await prisma.order.findUniqueOrThrow({ where: { ref: body.ref }, select: { id: true } });
    return { orderId: id, storeId: store.id, name };
  }

  async function wipe() {
    await prisma.reconciliationRun.deleteMany();
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('ALTER TABLE "LedgerEntry" DISABLE TRIGGER USER');
      await tx.$executeRawUnsafe('ALTER TABLE "LedgerTransaction" DISABLE TRIGGER USER');
      // The owner's fees and withdrawals (08-16) are append-only: a live fee changes the margin.
      await tx.$executeRawUnsafe('ALTER TABLE "OwnerEntry" DISABLE TRIGGER USER');
      await tx.ownerEntry.deleteMany({ where: { reversesId: { not: null } } });
      await tx.ownerEntry.deleteMany();
      await tx.$executeRawUnsafe('ALTER TABLE "OwnerEntry" ENABLE TRIGGER USER');
      await tx.orderEscrow.deleteMany();
      await tx.ledgerEntry.deleteMany();
      await tx.ledgerTransaction.deleteMany();
      await tx.$executeRawUnsafe('ALTER TABLE "LedgerEntry" ENABLE TRIGGER USER');
      await tx.$executeRawUnsafe('ALTER TABLE "LedgerTransaction" ENABLE TRIGGER USER');
    });
    await prisma.providerOperation.deleteMany();
    while ((await prisma.disbursement.deleteMany({ where: { retry: { is: null } } })).count > 0);
    await prisma.paymentIntent.deleteMany();
  }

  beforeEach(async () => {
    await wipe();
    mails.sent.length = 0;
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    await wipe();
    await world.cleanUp();
    await app.close();
  });

  const post = (kind: 'ESCROW_RELEASE' | 'PAYOUT_QUEUED' | 'REFUND_OWED' | 'COLLECTION', lines: LedgerLine[], id: string = randomUUID()) =>
    prisma.$transaction((tx) => ledger.post(tx, { origin: { kind, id }, lines }), { isolationLevel: 'ReadCommitted' });
  const collected = (shop: (typeof shops)[number], xaf: number) =>
    post('COLLECTION', [debit('PROVIDER_CASH', xaf), credit('ESCROW_HELD', xaf, { orderId: shop.orderId, storeId: shop.storeId })]);
  const released = (shop: (typeof shops)[number], xaf: number, fee: number) =>
    post('ESCROW_RELEASE', [
      debit('ESCROW_HELD', xaf, { orderId: shop.orderId, storeId: shop.storeId }),
      credit('PLATFORM_REVENUE', fee, { orderId: shop.orderId }),
      credit('SHOP_AVAILABLE', xaf - fee, { orderId: shop.orderId, storeId: shop.storeId }),
    ], shop.orderId);
  const taken = (shop: (typeof shops)[number], xaf: number) =>
    post('PAYOUT_QUEUED', [debit('SHOP_AVAILABLE', xaf, { storeId: shop.storeId }), credit('PAYOUT_IN_FLIGHT', xaf, { storeId: shop.storeId })]);
  /** A refund after the payout: the only way a shop comes to owe. */
  const refunded = (shop: (typeof shops)[number], xaf: number) =>
    post('REFUND_OWED', [debit('SHOP_AVAILABLE', xaf, { orderId: shop.orderId, storeId: shop.storeId }), credit('REFUNDS_PENDING', xaf, { orderId: shop.orderId })]);

  const view = (cookie = admin.cookie) => http().get('/v1/admin/money').set('Cookie', cookie);
  const shopList = (query: Record<string, string> = {}) => http().get('/v1/admin/money/shops').query(query).set('Cookie', admin.cookie);
  const compare = (cookie = admin.cookie) => http().post('/v1/admin/money/compare').set('Cookie', cookie);

  describe('who may (AC 13)', () => {
    const routes = [
      ['get', '/v1/admin/money'],
      ['get', '/v1/admin/money/shops'],
      ['post', '/v1/admin/money/compare'],
    ] as const;

    it.each(routes)('%s %s: 404 signed out, 404 for a reader and a seller, 403 without the second factor', async (method, path) => {
      const call = (cookie?: string) => (cookie ? request(app.getHttpServer())[method](path).set('Cookie', cookie) : request(app.getHttpServer())[method](path));
      await call().expect(404);
      const reader = await world.reader('reader');
      await call(reader.cookie).expect(404);
      await prisma.user.update({ where: { id: reader.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() } });
      await call(reader.cookie).expect(404);
      const fresh = await world.reader('second-admin');
      await prisma.user.update({ where: { id: fresh.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
      const res = await call(fresh.cookie).expect(403);
      expect(res.body.error.code).toBe('SECOND_FACTOR_REQUIRED');
      expect(await prisma.reconciliationRun.count()).toBe(0);
    });
  });

  it('shows the ledger’s totals, what is available and what is owed never netted (AC 12)', async () => {
    const [a, b, c] = shops as [(typeof shops)[number], (typeof shops)[number], (typeof shops)[number]];
    await collected(a, 15_690);
    await released(a, 15_690, 1_690);
    await collected(b, 20_000);
    // Shop C owes 3 000: a refund after its payout.
    await collected(c, 3_100);
    await released(c, 3_100, 100);
    await taken(c, 3_000);
    await refunded(c, 3_000);
    const { body } = await view().expect(200);
    const ledgerTotals = await totals(prisma);
    expect(body.totals).toEqual({
      heldXaf: ledgerTotals.ESCROW_HELD,
      setAsideXaf: 0,
      availableXaf: 14_000,
      owedByShopsXaf: 3_000,
      inFlightXaf: 3_000,
      refundsXaf: 3_000,
      revenueXaf: 1_790,
      providerFeesXaf: 0,
      withdrawnXaf: 0,
      // 1 790 earned, less 3 000 owed: never below 0.
      yoursXaf: 0,
    });
    expect(body.totals.availableXaf - body.totals.owedByShopsXaf).toBe(ledgerTotals.SHOP_AVAILABLE);

    const list = await shopList().expect(200);
    expect(list.body).toEqual({
      shops: [
        { storeId: c.storeId, name: c.name, heldXaf: 0, availableXaf: 0, owedXaf: 3_000, inFlightXaf: 3_000 },
        { storeId: a.storeId, name: a.name, heldXaf: 0, availableXaf: 14_000, owedXaf: 0, inFlightXaf: 0 },
        { storeId: b.storeId, name: b.name, heldXaf: 20_000, availableXaf: 0, owedXaf: 0, inFlightXaf: 0 },
      ],
      nextCursor: null,
    });
    const sum = (key: string) => (list.body.shops as Record<string, number>[]).reduce((total, shop) => total + shop[key]!, 0);
    expect([sum('heldXaf'), sum('availableXaf'), sum('owedXaf'), sum('inFlightXaf')]).toEqual([body.totals.heldXaf, body.totals.availableXaf, body.totals.owedByShopsXaf, body.totals.inFlightXaf]);

    // From any shop on, the rest in the same order.
    const after = await shopList({ after: `-3000:${c.storeId}` }).expect(200);
    expect(after.body.shops.map((shop: { storeId: string }) => shop.storeId)).toEqual([a.storeId, b.storeId]);
    const last = await shopList({ after: `0:${b.storeId}` }).expect(200);
    expect(last.body.shops).toEqual([]);
    await shopList({ after: 'x' }).expect(400);
  });

  it('pages the shops 50 at a time, none twice and none left out', async () => {
    const [first_] = shops as [(typeof shops)[number]];
    const { buyerId } = await prisma.order.findUniqueOrThrow({ where: { id: first_.orderId } });
    // 52 shops with money: one order each, as small as the database accepts.
    for (let i = 0; i < 52; i++) {
      const store = await world.shop(`Rayon ${i}`);
      const { id } = await prisma.order.create({
        data: {
          ref: `BNH-7777-${String(i).padStart(4, '0')}`,
          buyerId,
          storeId: store.id,
          mode: 'CUSTOMER_PICKUP',
          status: 'PENDING_PAYMENT',
          booksXaf: 100,
          deliveryFeeXaf: 0,
          totalXaf: 100,
          commissionRateBps: 0,
          providerFeeBps: 0,
          buyerShareBps: 0,
          buyerFeeXaf: 0,
          shopFeeXaf: 0,
          holdExpiresAt: new Date(),
          idempotencyKey: randomUUID(),
        },
        select: { id: true },
      });
      // Nothing available to any of them: the order among them is the id's.
      await collected({ orderId: id, storeId: store.id, name: '' }, 100);
    }
    const first = await shopList().expect(200);
    expect(first.body.shops).toHaveLength(50);
    const second = await shopList({ after: first.body.nextCursor }).expect(200);
    expect(second.body.shops).toHaveLength(2);
    expect(second.body.nextCursor).toBeNull();
    const ids = [...first.body.shops, ...second.body.shops].map((shop: { storeId: string }) => shop.storeId);
    expect(new Set(ids).size).toBe(52);
  }, 60_000);

  it('compares once a minute for everyone, by hand, telling nobody and leaving the night’s run (AC 11)', async () => {
    const provider = app.get<PaymentProvider>(PAYMENT_PROVIDER);
    const balance = vi.spyOn(provider, 'balance').mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      return { kind: 'solde', amount: 100 };
    });
    // A night already past: the comparison by hand is newer.
    await reconciliation.night(() => new Date(Date.UTC(2026, 10, 2, 1)));
    const night = await prisma.reconciliationRun.findFirstOrThrow();
    balance.mockClear();

    const answers = await Promise.all([compare(), compare()]);
    expect(answers.map((res) => res.status).sort((a, b) => a - b)).toEqual([200, 429]);
    const refused = answers.find((res) => res.status === 429)!;
    expect(refused.body.error).toMatchObject({ code: 'RECONCILIATION_TOO_SOON', details: { retryAt: expect.any(String) } });
    expect(balance).toHaveBeenCalledTimes(1);
    const done = answers.find((res) => res.status === 200)!;
    expect(done.body.run).toMatchObject({ verdict: 'DRIFT', soldeXaf: 100, cashXaf: 0, differenceXaf: 100 });
    await compare().expect(429);
    expect(await prisma.reconciliationRun.findMany({ where: { kind: 'BY_HAND' } })).toEqual([expect.objectContaining({ toldAt: null })]);
    expect(await prisma.reconciliationRun.findUniqueOrThrow({ where: { id: night.id } })).toEqual(night);
    expect(mails.sent).toEqual([]);

    const { body } = await view().expect(200);
    expect(body).toMatchObject({ simulated: true, night: { verdict: 'DRIFT', stale: true }, byHand: { verdict: 'DRIFT', stale: false }, lastComparedAt: expect.any(String) });
    // Tonight's is not old, and an older comparison by hand is no longer shown.
    await reconciliation.night();
    const tonight = (await view().expect(200)).body;
    expect(tonight.night).toMatchObject({ stale: false });
    expect(tonight.byHand).toBeNull();

    // A minute later, again.
    await prisma.reconciliationRun.updateMany({ where: { kind: 'BY_HAND' }, data: { createdAt: new Date(Date.now() - 61_000) } });
    await compare().expect(200);
    expect(await prisma.reconciliationRun.count({ where: { kind: 'BY_HAND' } })).toBe(2);
  });

  it('keeps, beside a failed night, the last verdict and the last answer before it (review 2)', async () => {
    const provider = app.get<PaymentProvider>(PAYMENT_PROVIDER);
    const balance = vi.spyOn(provider, 'balance').mockImplementation(async () => ({ kind: 'solde', amount: 100 }));
    const nightOf = (day: number) => reconciliation.night(() => new Date(Date.UTC(2026, 10, day, 1)));
    await nightOf(2);
    expect((await view().expect(200)).body).toMatchObject({ night: { verdict: 'DRIFT' }, answeredNight: null, silentSince: null });
    balance.mockImplementation(async () => {
      throw new ProviderUnreachable('timeout');
    });
    await nightOf(3);

    const { body } = await view().expect(200);
    expect(body.night).toMatchObject({ verdict: null, failure: 'UNREACHABLE' });
    expect(body.answeredNight).toMatchObject({ verdict: 'DRIFT', differenceXaf: 100, at: '2026-11-02T01:00:00.000Z' });
    expect(body.silentSince).toBe('2026-11-02T01:00:00.000Z');

    // Answered since, by hand: MMGate was not silent any more, so that answer is the last one (review 5).
    balance.mockImplementation(async () => ({ kind: 'solde', amount: 0 }));
    await compare().expect(200);
    const since = (await view().expect(200)).body;
    expect(since.byHand).toMatchObject({ verdict: 'MATCH' });
    expect(since.answeredNight).toEqual(since.byHand);
    expect(since.silentSince).toBe(since.byHand.at);
    expect(since.lastComparedAt).toBe(since.byHand.at);
  });

  it.each([
    ['a gap it no longer saw', 0, 20_000, { verdict: 'MATCH', differenceXaf: 0 }],
    ['a gap it saw', 20_000, 15_000, { verdict: 'DRIFT', differenceXaf: -5_000 }],
  ])('keeps, beside a failed night, the last answer by hand when a later comparison gets none: %s (review 5)', async (_, monday, tuesday, kept) => {
    const provider = app.get<PaymentProvider>(PAYMENT_PROVIDER);
    const balance = vi.spyOn(provider, 'balance');
    const answers = (amount: number | null) =>
      balance.mockImplementation(async () => {
        if (amount === null) throw new ProviderUnreachable('timeout');
        return { kind: 'solde', amount };
      });
    const nightOf = (day: number) => reconciliation.night(() => new Date(Date.UTC(2026, 10, day, 1)));
    const byHandAt = async (hour: number, verdict: null | object) => {
      await compare().expect(200);
      const at = new Date(Date.UTC(2026, 10, 3, hour));
      await prisma.reconciliationRun.updateMany({ where: { kind: 'BY_HAND', ...verdict }, data: { createdAt: at, updatedAt: at } });
      return at.toISOString();
    };
    await collected(shops[0]!, 20_000);
    answers(monday);
    await nightOf(2);
    answers(null);
    await nightOf(3);
    // After the silent night: 10:00 in Douala answers, 11:00 does not.
    answers(tuesday);
    const ten = await byHandAt(9, {});
    answers(null);
    const eleven = await byHandAt(10, { verdict: null });

    const { body } = await view().expect(200);
    expect(body).toMatchObject({ night: { verdict: null }, byHand: { verdict: null, at: eleven }, answeredNight: { ...kept, at: ten } });
    expect(body.silentSince).toBe(ten);
    expect(body.lastComparedAt).toBe(ten);
  });

  it.each([
    ['adds up', 0, { verdict: 'MATCH', differenceXaf: 0 }],
    ['sees another gap', 50, { verdict: 'DRIFT', differenceXaf: 50 }],
    ['gets no answer', null, { verdict: 'DRIFT', differenceXaf: 100 }],
  ])('keeps, beside a failed night, a comparison by hand made since the last answered night, which %s (review 4)', async (_, byHand, kept) => {
    const provider = app.get<PaymentProvider>(PAYMENT_PROVIDER);
    const balance = vi.spyOn(provider, 'balance');
    const answers = (amount: number | null) =>
      balance.mockImplementation(async () => {
        if (amount === null) throw new ProviderUnreachable('timeout');
        return { kind: 'solde', amount };
      });
    const nightOf = (day: number) => reconciliation.night(() => new Date(Date.UTC(2026, 10, day, 1)));
    answers(100);
    await nightOf(2);
    answers(byHand);
    await compare().expect(200);
    // By day, between the two nights.
    const since = new Date(Date.UTC(2026, 10, 2, 13));
    await prisma.reconciliationRun.updateMany({ where: { kind: 'BY_HAND' }, data: { createdAt: since, updatedAt: since } });
    answers(null);
    await nightOf(3);

    const { body } = await view().expect(200);
    expect(body).toMatchObject({ night: { verdict: null }, byHand: null, answeredNight: kept });
    // The silence is dated from the last answer, the one by hand when it got one.
    expect(body.silentSince).toBe(byHand === null ? '2026-11-02T01:00:00.000Z' : since.toISOString());
  });

  it('counts what waits on the owner', async () => {
    const sending = (status: 'HELD' | 'UNKNOWN' | 'QUEUED') =>
      prisma.disbursement.create({ data: { kind: 'SHOP', originId: randomUUID(), operator: 'MTN', msisdn: '671731450', amountXaf: 100, status, ...(status === 'HELD' ? { reason: 'NOT_SENT' } : {}), nextStepAt: new Date('2099-01-01'), triesFrom: new Date() } });
    await sending('HELD');
    await sending('UNKNOWN');
    await sending('QUEUED');
    const operation = async (shop: (typeof shops)[number], operator: 'MTN' | 'ORANGE', data: object) => {
      const intent = await prisma.paymentIntent.create({ data: { orderId: shop.orderId, purpose: 'COLLECTION', amountXaf: 100, operator, msisdn: '671731450' } });
      await prisma.providerOperation.create({ data: { intentId: intent.id, kind: 'COLLECT', ...data } });
    };
    const [a, b, c] = shops as [(typeof shops)[number], (typeof shops)[number], (typeof shops)[number]];
    await operation(a, 'MTN', { state: 'REQUIRES_REVIEW' });
    // An Orange code nobody dialed: not to be checked.
    await operation(b, 'ORANGE', { state: 'REQUIRES_REVIEW', raw: { kind: 'pending' } });
    // Late is what 08-07 refunds as late; a second payment or a suspended shop is not.
    const intent = await prisma.paymentIntent.create({ data: { orderId: c.orderId, purpose: 'COLLECTION', amountXaf: 100, operator: 'MTN', msisdn: '671731450' } });
    for (const orderOutcome of ['EXPIRED', 'RELEASED', 'PAYMENT_EXPIRED', 'CANCELLED', 'NOT_FOUND', 'ALREADY_PAID', 'SHOP_SUSPENDED'] as const)
      await prisma.providerOperation.create({ data: { intentId: intent.id, kind: 'COLLECT', state: 'SUCCEEDED', idoper: `TEST-${randomUUID()}`, orderOutcome, settledAt: new Date() } });
    const { body } = await view().expect(200);
    expect(body.counts).toEqual({ sendingsWaiting: 2, operationsToCheck: 1, latePayments: 5 });
  });
});
