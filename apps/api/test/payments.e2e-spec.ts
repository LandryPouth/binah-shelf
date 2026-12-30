import type { INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ErrorReporter } from '../src/common/reporting/error-reporter.js';
import { OrderPayments } from '../src/orders/public/index.js';
import { PAYMENT_POLL_JOB, PAYMENT_PROVIDER, type PaymentProvider, PaymentPoller } from '../src/payments/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'payments-e2e-';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** The simulated provider's scripts, by the last digit (gap G11). */
const PAYS = '671731430';
const REFUSES = '671731433';
const DUPLICATE = '671731436';
const TIMES_OUT = '671731439';

describe('a reader pays with MTN (story 08-01), through the simulated provider', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let poller: PaymentPoller;
  let provider: PaymentProvider;
  const captured = vi.fn();
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  let shop: { id: string };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ErrorReporter).useValue({ capture: captured }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    // The job runs only when a test says so, at the time it says.
    await app.get(SchedulerRegistry).getCronJob(PAYMENT_POLL_JOB).stop();
    prisma = app.get(PrismaService);
    poller = app.get(PaymentPoller);
    provider = app.get<PaymentProvider>(PAYMENT_PROVIDER);
    shop = await world.shop('Page 237');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    captured.mockReset();
  });

  afterAll(async () => {
    const mine = { order: { store: { slug: { startsWith: PREFIX } } } };
    const orders = await prisma.order.findMany({ where: mine.order, select: { id: true } });
    await prisma.providerOperation.deleteMany({ where: { intent: mine } });
    await prisma.paymentIntent.deleteMany({ where: mine });
    await prisma.auditEntry.deleteMany({ where: { subjectType: 'Order', subjectId: { in: orders.map((o) => o.id) } } });
    await world.cleanUp();
    await app.close();
  });

  /** Aïcha's order awaiting payment: her cookie, its ref, id and copy. */
  async function pending(label: string, at: { id: string } = shop) {
    const reader = await world.reader(label);
    const copy = await world.copy(at.id, 2, 7000);
    await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 2 }).expect(200);
    const { body } = await world.orderPickup(reader.cookie).expect(201);
    const { id } = await prisma.order.findUniqueOrThrow({ where: { ref: body.ref }, select: { id: true } });
    return { cookie: reader.cookie, ref: body.ref as string, id, copyId: copy.id };
  }
  const pay = (cookie: string, ref: string, msisdn: string, operator = 'MTN') => http().post(`/v1/orders/${ref}/payments`).set('Cookie', cookie).send({ operator, msisdn });
  const current = (cookie: string, ref: string) => http().get(`/v1/orders/${ref}/payments/current`).set('Cookie', cookie);
  const operations = (orderId: string) => prisma.providerOperation.findMany({ where: { intent: { orderId } }, orderBy: { createdAt: 'asc' } });
  const journal = (orderId: string) =>
    prisma.auditEntry.findMany({ where: { subjectType: 'Order', subjectId: orderId, action: { startsWith: 'PAYMENT_' } }, orderBy: { createdAt: 'asc' } });
  const statusOf = async (id: string) => (await prisma.order.findUniqueOrThrow({ where: { id }, select: { status: true } })).status;
  /** One run of the job `ms` from now. */
  const pollIn = (ms: number) => poller.poll(() => new Date(Date.now() + ms));
  /** The order's reservation, over since a minute (moved back whole: CHECKs keep creation before the end). */
  async function endHold(orderId: string) {
    const past = { createdAt: new Date(Date.now() - HOUR), expiresAt: new Date(Date.now() - MINUTE) };
    await prisma.stockReservation.updateMany({ where: { holderRef: orderId }, data: past });
    await prisma.order.update({ where: { id: orderId }, data: { createdAt: past.createdAt, holdExpiresAt: past.expiresAt } });
  }

  it('…0: asked, then confirmed by the job alone: one intent, one operation, the order paid, one journal line', async () => {
    const order = await pending('pays');
    const sent = vi.spyOn(provider, 'collect');

    const asked = await pay(order.cookie, order.ref, '+237 6 71 73 14 30').expect(202);
    expect(asked.body).toEqual({ paymentId: expect.any(String), state: 'WAITING_PHONE', failure: null, operator: 'MTN', msisdn: PAYS, amountXaf: 14_000 });
    const [accepted] = await operations(order.id);
    expect(accepted).toMatchObject({ kind: 'COLLECT', state: 'ACCEPTED', idoper: expect.any(String), raw: { kind: 'accepted' }, settledAt: null });
    // Our operation's id goes with the call, the order's total and nothing the client chose.
    expect(sent.mock.calls).toEqual([[{ msisdn: PAYS, amountXaf: 14_000, partnerRef: accepted!.id }]]);
    expect(await statusOf(order.id)).toBe('PENDING_PAYMENT');

    await pollIn(6_000);
    expect((await operations(order.id))[0]).toMatchObject({ state: 'PENDING', attempts: 1 });
    expect((await current(order.cookie, order.ref).expect(200)).body.state).toBe('WAITING_PHONE');

    await pollIn(12_000);
    const done = await operations(order.id);
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ state: 'SUCCEEDED', orderOutcome: 'PAID', nextPollAt: null, attempts: 2, settledAt: expect.any(Date) });
    expect(await prisma.paymentIntent.findMany({ where: { orderId: order.id }, select: { status: true, purpose: true } })).toEqual([{ status: 'SUCCEEDED', purpose: 'COLLECTION' }]);
    expect(await statusOf(order.id)).toBe('PAID');
    expect((await current(order.cookie, order.ref).expect(200)).body.state).toBe('PAID');
    const lines = await journal(order.id);
    expect(lines.map((l) => l.action)).toEqual(['PAYMENT_SUCCEEDED']);
    // Never the payer's number.
    expect(JSON.stringify(lines)).not.toContain(PAYS);

    // A later run has nothing left to read.
    await pollIn(HOUR);
    expect((await operations(order.id))[0]!.attempts).toBe(2);
    expect(await journal(order.id)).toHaveLength(1);
  });

  it('« Payer » again, replayed or at the same time: the same payment, one collection sent', async () => {
    const order = await pending('twice');
    const sent = vi.spyOn(provider, 'collect');
    const answers = await Promise.all([pay(order.cookie, order.ref, PAYS), pay(order.cookie, order.ref, PAYS), pay(order.cookie, order.ref, PAYS)]);
    expect(answers.map((a) => a.status)).toEqual([202, 202, 202]);
    const again = await pay(order.cookie, order.ref, REFUSES).expect(202);
    expect(new Set([...answers, again].map((a) => a.body.paymentId)).size).toBe(1);
    // Another number does not replace the one being asked.
    expect(again.body.msisdn).toBe(PAYS);
    expect(sent).toHaveBeenCalledTimes(1);
    expect(await operations(order.id)).toHaveLength(1);

    await pollIn(6_000);
    await pollIn(12_000);
    expect((await pay(order.cookie, order.ref, PAYS).expect(202)).body.state).toBe('PAID');
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('the operation is written SENDING before the provider is called', async () => {
    const order = await pending('sending');
    let seen: unknown;
    const real = provider.collect.bind(provider);
    vi.spyOn(provider, 'collect').mockImplementation(async (request) => {
      seen = await prisma.providerOperation.findUnique({ where: { id: request.partnerRef }, select: { state: true, idoper: true } });
      return real(request);
    });
    await pay(order.cookie, order.ref, PAYS).expect(202);
    expect(seen).toEqual({ state: 'SENDING', idoper: null });
  });

  it('…3: refused on the phone: failed, the order still awaits payment, and a new try is a second operation of the same payment', async () => {
    const order = await pending('refuses');
    const first = await pay(order.cookie, order.ref, REFUSES).expect(202);
    await pollIn(6_000);
    await pollIn(12_000);
    expect((await operations(order.id))[0]).toMatchObject({ state: 'CANCELLED', orderOutcome: null, raw: { kind: 'cancelled' } });
    expect(await prisma.paymentIntent.findFirstOrThrow({ where: { orderId: order.id }, select: { status: true } })).toEqual({ status: 'FAILED' });
    expect(await statusOf(order.id)).toBe('PENDING_PAYMENT');
    expect((await current(order.cookie, order.ref).expect(200)).body).toMatchObject({ state: 'FAILED', failure: 'REFUSED' });
    expect((await journal(order.id)).map((l) => l.action)).toEqual(['PAYMENT_FAILED']);

    const retry = await pay(order.cookie, order.ref, PAYS).expect(202);
    expect(retry.body).toMatchObject({ paymentId: first.body.paymentId, state: 'WAITING_PHONE', msisdn: PAYS });
    await pollIn(6_000);
    await pollIn(12_000);
    expect((await operations(order.id)).map((o) => o.state)).toEqual(['CANCELLED', 'SUCCEEDED']);
    expect(await statusOf(order.id)).toBe('PAID');
  });

  it('…6: a probable duplicate creates nothing: failed at once, with why', async () => {
    const order = await pending('duplicate');
    expect((await pay(order.cookie, order.ref, DUPLICATE).expect(202)).body).toMatchObject({ state: 'FAILED', failure: 'DUPLICATE' });
    expect(await operations(order.id)).toMatchObject([{ state: 'CANCELLED', idoper: null }]);
  });

  it('…9: a timed-out collection is unknown, never resent nor read as paid or failed', async () => {
    const order = await pending('timeout');
    const sent = vi.spyOn(provider, 'collect');
    expect((await pay(order.cookie, order.ref, TIMES_OUT).expect(202)).body).toMatchObject({ state: 'CHECKING', failure: null });
    expect((await pay(order.cookie, order.ref, PAYS).expect(202)).body.state).toBe('CHECKING');
    expect(sent).toHaveBeenCalledTimes(1);
    await pollIn(6_000);
    await pollIn(25 * HOUR);
    expect(await operations(order.id)).toMatchObject([{ state: 'UNKNOWN', idoper: null, attempts: 0 }]);
    expect(await statusOf(order.id)).toBe('PENDING_PAYMENT');
    expect(await journal(order.id)).toEqual([]);
  });

  it('a crash before the provider’s answer: SENDING becomes unknown, never sent again', async () => {
    const order = await pending('crash');
    await pay(order.cookie, order.ref, PAYS).expect(202);
    const [operation] = await operations(order.id);
    await prisma.providerOperation.update({ where: { id: operation!.id }, data: { state: 'SENDING', idoper: null, nextPollAt: null } });
    await pollIn(MINUTE);
    expect((await operations(order.id))[0]!.state).toBe('SENDING');
    await pollIn(3 * MINUTE);
    expect((await operations(order.id))[0]!.state).toBe('UNKNOWN');
    expect((await current(order.cookie, order.ref).expect(200)).body.state).toBe('CHECKING');
  });

  it('paid after the reservation ended: the order is not paid, the operation says why, one PAYMENT_UNMATCHED line', async () => {
    const order = await pending('late');
    await pay(order.cookie, order.ref, PAYS).expect(202);
    await pollIn(6_000);
    await endHold(order.id);
    await pollIn(12_000);
    expect((await operations(order.id))[0]).toMatchObject({ state: 'SUCCEEDED', orderOutcome: 'EXPIRED' });
    expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { paidAt: true } })).toEqual({ paidAt: null });
    expect(await statusOf(order.id)).not.toBe('PAID');
    expect((await journal(order.id)).map((l) => l.action)).toEqual(['PAYMENT_UNMATCHED']);
    // Money came: never « réessayez » (it would be paid twice).
    expect((await current(order.cookie, order.ref).expect(200)).body.state).toBe('CHECKING');
    const sent = vi.spyOn(provider, 'collect');
    expect((await pay(order.cookie, order.ref, PAYS).expect(202)).body.state).toBe('CHECKING');
    expect(sent).not.toHaveBeenCalled();
  });

  it('paid after the sweep expired the order, or for a shop suspended meanwhile: kept with its reason', async () => {
    const expired = await pending('swept');
    await pay(expired.cookie, expired.ref, PAYS).expect(202);
    await prisma.order.update({ where: { id: expired.id }, data: { status: 'PAYMENT_EXPIRED' } });
    const store = await world.shop('Feuillets suspendus');
    const suspended = await pending('suspended', store);
    await pay(suspended.cookie, suspended.ref, PAYS).expect(202);
    await prisma.store.update({ where: { id: store.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
    await pollIn(6_000);
    await pollIn(12_000);
    expect((await operations(expired.id))[0]).toMatchObject({ state: 'SUCCEEDED', orderOutcome: 'PAYMENT_EXPIRED' });
    expect((await operations(suspended.id))[0]).toMatchObject({ state: 'SUCCEEDED', orderOutcome: 'SHOP_SUSPENDED' });
    for (const { id } of [expired, suspended]) expect((await journal(id)).map((l) => l.action)).toEqual(['PAYMENT_UNMATCHED']);
    expect(await statusOf(expired.id)).toBe('PAYMENT_EXPIRED');
    expect(await statusOf(suspended.id)).toBe('PENDING_PAYMENT');
  });

  it('two runs at once pay once: one read each, one journal line', async () => {
    const order = await pending('runs');
    await pay(order.cookie, order.ref, PAYS).expect(202);
    await pollIn(6_000);
    const reads = vi.spyOn(provider, 'status');
    const idoper = (await operations(order.id))[0]!.idoper!;
    await Promise.all([pollIn(12_000), pollIn(12_000)]);
    expect(reads.mock.calls.filter(([id]) => id === idoper)).toHaveLength(1);
    expect((await journal(order.id)).map((l) => l.action)).toEqual(['PAYMENT_SUCCEEDED']);
    expect(await prisma.orderStatusHistory.count({ where: { orderId: order.id, to: 'PAID' } })).toBe(1);
  });

  it('an unreadable status is never a success: read again, reported once without the number; past 24 h, the owner’s review', async () => {
    const order = await pending('unreadable');
    await pay(order.cookie, order.ref, PAYS).expect(202);
    vi.spyOn(provider, 'status').mockResolvedValue({ kind: 'unknown', raw: { route: 'status', etat: 777, codeInterpretation: null } });
    await pollIn(6_000);
    await pollIn(12_000);
    expect((await operations(order.id))[0]).toMatchObject({ state: 'ACCEPTED', attempts: 2, raw: { kind: 'unknown', etat: 777 } });
    const mine = captured.mock.calls.filter(([, context]) => context.source === 'payment');
    expect(mine).toEqual([[expect.objectContaining({ name: 'ProviderAnswerProblem' }), { source: 'payment', errorCode: 'PROVIDER_UNKNOWN' }]]);
    expect(String(mine[0]![0])).not.toContain(PAYS);
    await pollIn(25 * HOUR);
    expect((await operations(order.id))[0]).toMatchObject({ state: 'REQUIRES_REVIEW', nextPollAt: null });
    expect((await current(order.cookie, order.ref).expect(200)).body.state).toBe('CHECKING');
    expect(await statusOf(order.id)).toBe('PENDING_PAYMENT');
  });

  it('another reader, the shop’s side or the owner: 404, signed out: 401, nothing written nor sent', async () => {
    const order = await pending('mine');
    const other = await world.reader('other');
    const seller = await world.reader('seller');
    const admin = await world.reader('admin');
    await prisma.user.update({ where: { id: seller.id }, data: { role: 'SELLER' } });
    await prisma.user.update({ where: { id: admin.id }, data: { role: 'ADMIN' } });
    await prisma.store.update({ where: { id: shop.id }, data: { ownerId: seller.id, reviewedAt: new Date(), reviewedById: admin.id } });
    const sent = vi.spyOn(provider, 'collect');
    for (const { cookie } of [other, seller, admin]) {
      expect((await pay(cookie, order.ref, PAYS).expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');
      expect((await current(cookie, order.ref).expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');
    }
    await http().post(`/v1/orders/${order.ref}/payments`).send({ operator: 'MTN', msisdn: PAYS }).expect(401);
    await http().get(`/v1/orders/${order.ref}/payments/current`).expect(401);
    expect(sent).not.toHaveBeenCalled();
    expect(await prisma.paymentIntent.count({ where: { orderId: order.id } })).toBe(0);
    await prisma.store.update({ where: { id: shop.id }, data: { ownerId: null, reviewedAt: null, reviewedById: null } });
  });

  it('refused before anything is sent: Orange, a bad number, an amount or a status from the client, an ended order', async () => {
    const order = await pending('refusals');
    const sent = vi.spyOn(provider, 'collect');
    expect((await current(order.cookie, order.ref).expect(404)).body.error.code).toBe('PAYMENT_NOT_FOUND');
    expect((await pay(order.cookie, order.ref, '690123456', 'ORANGE').expect(422)).body.error.code).toBe('PAYMENT_OPERATOR_UNAVAILABLE');
    await pay(order.cookie, order.ref, '222123456').expect(400);
    await http().post(`/v1/orders/${order.ref}/payments`).set('Cookie', order.cookie).send({ operator: 'MTN', msisdn: PAYS, amountXaf: 1 }).expect(400);
    await http().post(`/v1/orders/${order.ref}/payments`).set('Cookie', order.cookie).send({ operator: 'MTN', msisdn: PAYS, status: 'PAID' }).expect(400);
    await endHold(order.id);
    expect((await pay(order.cookie, order.ref, PAYS).expect(409)).body.error.code).toBe('ORDER_NOT_PAYABLE');
    await prisma.order.update({ where: { id: order.id }, data: { status: 'CANCELLED' } });
    expect((await pay(order.cookie, order.ref, PAYS).expect(409)).body.error.code).toBe('ORDER_NOT_PAYABLE');
    expect(sent).not.toHaveBeenCalled();
    expect(await prisma.paymentIntent.count({ where: { orderId: order.id } })).toBe(0);
  });

  it('the shop’s new-order email leaves once the payment committed (markPaidIn’s `tell`)', async () => {
    const order = await pending('mail');
    const told = vi.spyOn(app.get(OrderPayments) as unknown as { tellShop(id: string, ref: string): void }, 'tellShop');
    await pay(order.cookie, order.ref, PAYS).expect(202);
    await pollIn(6_000);
    expect(told).not.toHaveBeenCalled();
    await pollIn(12_000);
    expect(told.mock.calls).toEqual([[order.id, order.ref]]);
    await app.get(OrderPayments).settled();
  });

  it('the per-account limit: the 3rd « Payer » is 429 when the limit is 2, nothing sent', async () => {
    const order = await pending('limit');
    const before = process.env.PAYMENT_ACCOUNT_LIMIT;
    process.env.PAYMENT_ACCOUNT_LIMIT = '2';
    try {
      await pay(order.cookie, order.ref, PAYS).expect(202);
      await pay(order.cookie, order.ref, PAYS).expect(202);
      expect((await pay(order.cookie, order.ref, PAYS).expect(429)).body.error.code).toBe('RATE_LIMITED');
    } finally {
      process.env.PAYMENT_ACCOUNT_LIMIT = before;
    }
  });
});
