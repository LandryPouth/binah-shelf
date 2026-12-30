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
import { cartWorld, READER_PASS } from './fixtures/cart-world.js';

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
  /** Readers whose account a test deletes: anonymised, no longer under the prefix. */
  const deleted: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ErrorReporter).useValue({ capture: captured }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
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
    await prisma.dispute.deleteMany({ where: { orderId: { in: orders.map((o) => o.id) } } });
    await world.cleanUp(deleted);
    await app.close();
  });

  /** Aïcha's order awaiting payment: her cookie, its ref, id and copy. */
  async function pending(label: string, at: { id: string } = shop) {
    const reader = await world.reader(label);
    const copy = await world.copy(at.id, 2, 7000);
    await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 2 }).expect(200);
    const { body } = await world.orderPickup(reader.cookie).expect(201);
    const { id } = await prisma.order.findUniqueOrThrow({ where: { ref: body.ref }, select: { id: true } });
    return { cookie: reader.cookie, readerId: reader.id, ref: body.ref as string, id, copyId: copy.id };
  }
  const pay = (cookie: string, ref: string, msisdn: string, operator = 'MTN') => http().post(`/v1/orders/${ref}/payments`).set('Cookie', cookie).send({ operator, msisdn });
  const current = (cookie: string, ref: string) => http().get(`/v1/orders/${ref}/payments/current`).set('Cookie', cookie);
  const operations = (orderId: string) => prisma.providerOperation.findMany({ where: { intent: { orderId } }, orderBy: { createdAt: 'asc' } });
  const journal = (orderId: string) =>
    prisma.auditEntry.findMany({ where: { subjectType: 'Order', subjectId: orderId, action: { startsWith: 'PAYMENT_' } }, orderBy: { createdAt: 'asc' } });
  const statusOf = async (id: string) => (await prisma.order.findUniqueOrThrow({ where: { id }, select: { status: true } })).status;
  /** One run of the job `ms` from now. */
  const pollIn = (ms: number) => poller.poll(() => new Date(Date.now() + ms));
  const cancel = (cookie: string, ref: string) => http().post(`/v1/orders/${ref}/cancel`).set('Cookie', cookie);
  const paymentReports = () => captured.mock.calls.filter(([, context]) => context.source === 'payment').map(([, context]) => context);
  /** The order's reservation, over since a minute, or ending `left` ms from now (moved back whole: CHECKs keep creation before the end). */
  async function endHold(orderId: string, left = -MINUTE) {
    const past = { createdAt: new Date(Date.now() - HOUR), expiresAt: new Date(Date.now() + left) };
    await prisma.stockReservation.updateMany({ where: { holderRef: orderId }, data: past });
    await prisma.order.update({ where: { id: orderId }, data: { createdAt: past.createdAt, holdExpiresAt: past.expiresAt } });
  }

  it('…0: asked, then confirmed by the job alone: one intent, one operation, the order paid, one journal line', async () => {
    const order = await pending('pays');
    const sent = vi.spyOn(provider, 'collect');

    const asked = await pay(order.cookie, order.ref, '+237 6 71 73 14 30').expect(202);
    expect(asked.body).toEqual({ paymentId: expect.any(String), state: 'WAITING_PHONE', failure: null, operator: 'MTN', msisdn: PAYS, amountXaf: 14_000, orderEnded: false });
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
    // Money came: said as received and owed back, never « réessayez » (it would be paid twice).
    expect((await current(order.cookie, order.ref).expect(200)).body).toMatchObject({ state: 'REFUND_DUE', failure: null, orderEnded: true });
    const sent = vi.spyOn(provider, 'collect');
    expect((await pay(order.cookie, order.ref, PAYS).expect(202)).body.state).toBe('REFUND_DUE');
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
    expect(mine).toEqual([[expect.objectContaining({ name: 'ProviderAnswerProblem' }), { source: 'payment', errorCode: 'PROVIDER_UNKNOWN', operationId: (await operations(order.id))[0]!.id }]]);
    expect(String(mine[0]![0])).not.toContain(PAYS);
    await pollIn(25 * HOUR);
    expect((await operations(order.id))[0]).toMatchObject({ state: 'REQUIRES_REVIEW', nextPollAt: null });
    expect((await current(order.cookie, order.ref).expect(200)).body.state).toBe('CHECKING');
    expect(await statusOf(order.id)).toBe('PENDING_PAYMENT');
  });

  // Review round 1.

  it('the job is registered, and never runs by itself in a test app', () => {
    expect(app.get(SchedulerRegistry).getCronJob(PAYMENT_POLL_JOB).isActive).toBe(false);
  });

  it('no cancel while the payment is under way, unknown or received: 409, the order and its copies kept; once refused, the cancel goes through', async () => {
    const open = await pending('cancel-open');
    await pay(open.cookie, open.ref, REFUSES).expect(202);
    expect((await cancel(open.cookie, open.ref).expect(409)).body.error.code).toBe('ORDER_PAYMENT_UNDER_WAY');
    expect(await statusOf(open.id)).toBe('PENDING_PAYMENT');
    expect((await prisma.stockReservation.findMany({ where: { holderRef: open.id }, select: { status: true } })).map((h) => h.status)).toEqual(['ACTIVE']);

    const unknown = await pending('cancel-unknown');
    await pay(unknown.cookie, unknown.ref, TIMES_OUT).expect(202);
    expect((await cancel(unknown.cookie, unknown.ref).expect(409)).body.error.code).toBe('ORDER_PAYMENT_UNDER_WAY');

    await pollIn(6_000);
    await pollIn(12_000);
    expect((await current(open.cookie, open.ref).expect(200)).body.state).toBe('FAILED');
    expect((await cancel(open.cookie, open.ref).expect(200)).body.status).toBe('CANCELLED');
  });

  it('« Payer » and the cancel at the same time: either cancelled and nothing sent, or asked and not cancelled', async () => {
    const sent = vi.spyOn(provider, 'collect');
    for (let round = 0; round < 6; round++) {
      const order = await pending(`race-${round}`);
      sent.mockClear();
      const [paid, cancelled] = await Promise.all([pay(order.cookie, order.ref, PAYS), cancel(order.cookie, order.ref)]);
      const isCancelled = (await statusOf(order.id)) === 'CANCELLED';
      expect({ pay: paid.status, cancel: cancelled.status, sent: sent.mock.calls.length }).toEqual(isCancelled ? { pay: 409, cancel: 200, sent: 0 } : { pay: 202, cancel: 409, sent: 1 });
    }
  });

  it('the cancel reads the payment under the order’s lock: a « Payer » that has not committed yet is waited for', async () => {
    const order = await pending('race-held');
    let answer: Promise<{ status: number }> | undefined;
    await prisma.$transaction(async (tx) => {
      // What « Payer » holds and writes before it commits.
      await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${order.id}::uuid FOR UPDATE`;
      const intent = await tx.paymentIntent.create({ data: { orderId: order.id, purpose: 'COLLECTION', amountXaf: 14_000, operator: 'MTN', msisdn: PAYS } });
      await tx.providerOperation.create({ data: { intentId: intent.id, kind: 'COLLECT', state: 'SENDING' } });
      answer = cancel(order.cookie, order.ref).then((res) => ({ status: res.status }));
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    expect(await answer).toEqual({ status: 409 });
    expect(await statusOf(order.id)).toBe('PENDING_PAYMENT');
  });

  it('the order ended with the request still on the phone: checking, never « confirm », and said ended', async () => {
    const order = await pending('ended-open');
    await pay(order.cookie, order.ref, PAYS).expect(202);
    await endHold(order.id);
    expect((await current(order.cookie, order.ref).expect(200)).body).toMatchObject({ state: 'CHECKING', orderEnded: true });
    await http().get(`/v1/orders/${order.ref}`).set('Cookie', order.cookie).expect(200);
    expect(await statusOf(order.id)).toBe('PAYMENT_EXPIRED');
    expect((await current(order.cookie, order.ref).expect(200)).body).toMatchObject({ state: 'CHECKING', orderEnded: true });
  });

  it('less than 2 minutes of reservation left: refused with why, nothing written nor sent; a payment already asked still answers', async () => {
    const order = await pending('too-late');
    const sent = vi.spyOn(provider, 'collect');
    await endHold(order.id, 2 * MINUTE - 5_000);
    expect((await pay(order.cookie, order.ref, PAYS).expect(409)).body.error.code).toBe('PAYMENT_TOO_LATE');
    expect(await prisma.paymentIntent.count({ where: { orderId: order.id } })).toBe(0);
    expect(sent).not.toHaveBeenCalled();
    await endHold(order.id, 2 * MINUTE + 30_000);
    await pay(order.cookie, order.ref, PAYS).expect(202);
    await endHold(order.id, MINUTE);
    expect((await pay(order.cookie, order.ref, PAYS).expect(202)).body.state).toBe('WAITING_PHONE');
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('a refused try dated ahead by another instance’s clock never hides the open one: same payment, no 500, nothing sent', async () => {
    const order = await pending('skew');
    await pay(order.cookie, order.ref, PAYS).expect(202);
    const [open] = await operations(order.id);
    const ahead = new Date(Date.now() + 5 * MINUTE);
    await prisma.providerOperation.create({ data: { intentId: open!.intentId, kind: 'COLLECT', state: 'CANCELLED', raw: { kind: 'cancelled' }, createdAt: ahead, settledAt: ahead } });
    const sent = vi.spyOn(provider, 'collect');
    expect((await pay(order.cookie, order.ref, PAYS).expect(202)).body.state).toBe('WAITING_PHONE');
    expect((await current(order.cookie, order.ref).expect(200)).body.state).toBe('WAITING_PHONE');
    expect(sent).not.toHaveBeenCalled();
  });

  it('a first write that fails after the provider accepted: written again, the IDOPER kept, the payment goes on', async () => {
    const order = await pending('write-fails');
    const real = prisma.$transaction.bind(prisma) as (...args: unknown[]) => Promise<unknown>;
    let failures = 0;
    vi.spyOn(provider, 'collect').mockImplementation(async () => {
      // The next transaction is the one that writes this answer.
      vi.spyOn(prisma, '$transaction').mockImplementationOnce((() => {
        failures++;
        return Promise.reject(new Error('the database is away'));
      }) as never).mockImplementation(real as never);
      return { kind: 'accepted', idoper: 'SIM-pays-write-fails' };
    });
    expect((await pay(order.cookie, order.ref, PAYS).expect(202)).body.state).toBe('WAITING_PHONE');
    expect(failures).toBe(1);
    expect(await operations(order.id)).toMatchObject([{ state: 'ACCEPTED', idoper: 'SIM-pays-write-fails' }]);
  });

  it('what only the owner can settle is reported once each: a timed-out request, one never answered, one without an end after 24 h', async () => {
    const timedOut = await pending('alert-timeout');
    await pay(timedOut.cookie, timedOut.ref, TIMES_OUT).expect(202);
    const id = async (orderId: string) => (await operations(orderId))[0]!.id;
    expect(paymentReports()).toEqual([{ source: 'payment', errorCode: 'PROVIDER_UNREACHABLE', operationId: await id(timedOut.id) }]);

    captured.mockReset();
    const stale = await pending('alert-stale');
    await pay(stale.cookie, stale.ref, PAYS).expect(202);
    await prisma.providerOperation.update({ where: { id: await id(stale.id) }, data: { state: 'SENDING', idoper: null, nextPollAt: null } });
    await pollIn(3 * MINUTE);
    await pollIn(3 * MINUTE);
    const staleId = await id(stale.id);
    // Of this operation: the job also gives up those other tests left behind.
    expect(paymentReports().filter((r) => r.operationId === staleId)).toEqual([{ source: 'payment', errorCode: 'PAYMENT_SENDING_STALE', operationId: staleId }]);

    captured.mockReset();
    const review = await pending('alert-review');
    await pay(review.cookie, review.ref, PAYS).expect(202);
    vi.spyOn(provider, 'status').mockResolvedValue({ kind: 'pending' });
    await pollIn(25 * HOUR);
    await pollIn(26 * HOUR);
    const reviewId = await id(review.id);
    expect(paymentReports().filter((r) => r.operationId === reviewId)).toEqual([{ source: 'payment', errorCode: 'PAYMENT_REQUIRES_REVIEW', operationId: reviewId }]);
  });

  it('money for an order something else had already paid: unmatched, never a normal success', async () => {
    const order = await pending('already-paid');
    await pay(order.cookie, order.ref, PAYS).expect(202);
    expect(await app.get(OrderPayments).markPaid(order.id)).toMatchObject({ ok: true, status: 'PAID' });
    await pollIn(6_000);
    await pollIn(12_000);
    expect((await operations(order.id))[0]).toMatchObject({ state: 'SUCCEEDED', orderOutcome: 'ALREADY_PAID' });
    const lines = await journal(order.id);
    expect(lines.map((l) => l.action)).toEqual(['PAYMENT_UNMATCHED']);
    expect(lines[0]!.after).toMatchObject({ orderOutcome: 'ALREADY_PAID' });
    await app.get(OrderPayments).settled();
  });

  it('one number is asked at most 5 times an hour, whatever the account; a replay does not count, another number still goes', async () => {
    const number = '671731420';
    const before = process.env.PAYMENT_NUMBER_LIMIT;
    process.env.PAYMENT_NUMBER_LIMIT = '';
    const sent = vi.spyOn(provider, 'collect');
    try {
      for (let i = 0; i < 5; i++) {
        const order = await pending(`number-${i}`);
        await pay(order.cookie, order.ref, number).expect(202);
        await pay(order.cookie, order.ref, number).expect(202);
      }
      const sixth = await pending('number-5');
      const refused = await pay(sixth.cookie, sixth.ref, number).expect(429);
      expect(refused.body.error).toMatchObject({ code: 'RATE_LIMITED', details: { limit: 'payingNumber' } });
      expect(sent).toHaveBeenCalledTimes(5);
      expect(await prisma.paymentIntent.count({ where: { orderId: sixth.id } })).toBe(0);
      await pay(sixth.cookie, sixth.ref, '671731421').expect(202);
    } finally {
      process.env.PAYMENT_NUMBER_LIMIT = before;
    }
  });

  describe('the paying number of a deleted account', () => {
    const numberOf = async (orderId: string) => (await prisma.paymentIntent.findFirstOrThrow({ where: { orderId }, select: { msisdn: true } })).msisdn;
    async function deleteAccount(order: { cookie: string; readerId: string }) {
      deleted.push(order.readerId);
      await http().delete('/v1/me').set('Cookie', order.cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(204);
    }

    it('nothing open nor owed: the rows stay, the number masked at once; a live account’s number is never touched', async () => {
      const gone = await pending('gone-failed');
      const live = await pending('live-failed');
      for (const { cookie, ref } of [gone, live]) await pay(cookie, ref, DUPLICATE).expect(202);
      await deleteAccount(gone);
      expect(await numberOf(gone.id)).toBe('*******36');
      expect(await operations(gone.id)).toHaveLength(1);
      await pollIn(6_000);
      expect(await numberOf(live.id)).toBe(DUPLICATE);
    });

    it('a payment still open keeps it until the job reads its end', async () => {
      const order = await pending('gone-open');
      await pay(order.cookie, order.ref, REFUSES).expect(202);
      await deleteAccount(order);
      expect(await numberOf(order.id)).toBe(REFUSES);
      await pollIn(6_000);
      await pollIn(12_000);
      expect(await numberOf(order.id)).toBe('*******33');
    });

    it('money owed back keeps it; a paid order keeps it until 30 days after the handover, and longer once disputed', async () => {
      const owed = await pending('gone-owed');
      const paid = await pending('gone-paid');
      const disputed = await pending('gone-disputed');
      for (const { cookie, ref } of [owed, paid, disputed]) await pay(cookie, ref, PAYS).expect(202);
      await pollIn(6_000);
      await endHold(owed.id);
      await pollIn(12_000);
      for (const order of [owed, paid, disputed]) await deleteAccount(order);
      const handOver = (id: string) => prisma.order.update({ where: { id }, data: { status: 'HANDED_OVER', handedOverAt: new Date() } });
      await handOver(paid.id);
      await handOver(disputed.id);
      await prisma.dispute.create({ data: { orderId: disputed.id, reason: 'NOT_HANDED_OVER', itemIds: [disputed.id] } });

      await pollIn(29 * 24 * HOUR);
      for (const { id } of [owed, paid, disputed]) expect(await numberOf(id)).toBe(PAYS);
      await pollIn(31 * 24 * HOUR);
      expect(await numberOf(paid.id)).toBe('*******30');
      for (const { id } of [owed, disputed]) expect(await numberOf(id)).toBe(PAYS);
      await app.get(OrderPayments).settled();
    });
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
