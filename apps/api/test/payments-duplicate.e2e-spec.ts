import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { inspect } from 'node:util';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AuditService } from '../src/audit/public/index.js';
import { ErrorReporter } from '../src/common/reporting/error-reporter.js';
import { MmgateProvider, PAYMENT_PROVIDER, type PaymentProvider, PaymentPoller, ProviderUnreachable } from '../src/payments/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';
import { expectLedger, forgetLedger } from './fixtures/ledger-world.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'duplicate-e2e-';
const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
/** The simulated provider's scripts, by the last digit (gap G11): …6 answers 600 without the confirmation. */
const PAYS = '671731440';
const REFUSES = '671731443';
const DUPLICATE = '671731446';
const TIMES_OUT = '671731449';

describe('the same request asked again (story 08-11): wait, then confirm', () => {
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
    prisma = app.get(PrismaService);
    poller = app.get(PaymentPoller);
    provider = app.get<PaymentProvider>(PAYMENT_PROVIDER);
    shop = await world.shop('Page 237');
  });

  // A request another test left open must not be « the same request » of the next one: every test has its own readers.
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    captured.mockReset();
  });

  afterAll(async () => {
    const mine = { order: { store: { slug: { startsWith: PREFIX } } } };
    const orders = await prisma.order.findMany({ where: mine.order, select: { id: true } });
    // The ledger refuses a DELETE: its rows go first, with its triggers off (story 08-04).
    await forgetLedger(prisma, orders.map((o) => o.id));
    await prisma.providerOperation.deleteMany({ where: { intent: mine } });
    await prisma.paymentIntent.deleteMany({ where: mine });
    await prisma.auditEntry.deleteMany({ where: { subjectType: 'Order', subjectId: { in: orders.map((o) => o.id) } } });
    await world.cleanUp([]);
    await app.close();
  });

  type Reader = Awaited<ReturnType<typeof world.reader>>;
  /** An order of `reader` awaiting payment, 15 820 F (14 000 F of books and their fee) unless another price. */
  async function orderOf(reader: Reader, priceXaf = 7000) {
    const copy = await world.copy(shop.id, 2, priceXaf);
    await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 2 }).expect(200);
    const { body } = await world.orderPickup(reader.cookie).expect(201);
    const { id } = await prisma.order.findUniqueOrThrow({ where: { ref: body.ref }, select: { id: true } });
    return { cookie: reader.cookie, readerId: reader.id, ref: body.ref as string, id };
  }
  const pending = async (label: string) => orderOf(await world.reader(label));
  /** Aïcha's two orders of the same total. */
  async function two(label: string) {
    const reader = await world.reader(label);
    return [await orderOf(reader), await orderOf(reader)] as const;
  }

  const send = (cookie: string, ref: string, body: object) => http().post(`/v1/orders/${ref}/payments`).set('Cookie', cookie).send(body);
  const pay = (order: { cookie: string; ref: string }, msisdn: string, more: object = {}) => send(order.cookie, order.ref, { operator: 'MTN', msisdn, ...more });
  const current = (order: { cookie: string; ref: string }) => http().get(`/v1/orders/${order.ref}/payments/current`).set('Cookie', order.cookie);
  const operations = (orderId: string) => prisma.providerOperation.findMany({ where: { intent: { orderId } }, orderBy: { createdAt: 'asc' } });
  const confirmedLines = (orderId: string) => prisma.auditEntry.findMany({ where: { subjectType: 'Order', subjectId: orderId, action: 'PAYMENT_DUPLICATE_CONFIRMED' }, orderBy: { createdAt: 'asc' } });
  const statusOf = async (id: string) => (await prisma.order.findUniqueOrThrow({ where: { id }, select: { status: true } })).status;
  const pollIn = (ms: number) => poller.poll(() => new Date(Date.now() + ms));
  /** Two reads of the job: the simulated provider's « awaiting », then its end (refused …3, paid …0). */
  async function settle() {
    await pollIn(6_000);
    await pollIn(12_000);
  }
  /** As if every operation of the order had happened `ms` earlier. */
  async function age(orderId: string, ms: number) {
    for (const operation of await operations(orderId))
      await prisma.providerOperation.update({
        where: { id: operation.id },
        data: { createdAt: new Date(operation.createdAt.getTime() - ms), ...(operation.settledAt ? { settledAt: new Date(operation.settledAt.getTime() - ms) } : {}) },
      });
  }
  /** The order's reservation, over since a minute, or ending `left` ms from now. */
  async function endHold(orderId: string, left = -MINUTE) {
    const past = { createdAt: new Date(Date.now() - HOUR), expiresAt: new Date(Date.now() + left) };
    await prisma.stockReservation.updateMany({ where: { holderRef: orderId }, data: past });
    await prisma.order.update({ where: { id: orderId }, data: { createdAt: past.createdAt, holdExpiresAt: past.expiresAt } });
  }

  /** `run` on an instance whose clock is `ms` off. */
  async function offClock<T>(ms: number, run: () => PromiseLike<T>): Promise<T> {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(Date.now() + ms) });
    try {
      return await run();
    } finally {
      vi.useRealTimers();
    }
  }
  /** Within the 10 s that end at `top`: a count the test's own run time has shortened. */
  const about = (value: unknown, top: number) => {
    expect(value).toBeLessThanOrEqual(top);
    expect(value).toBeGreaterThan(top - 10);
  };

  /** `collect`'s answers one after the other, each MMGate's body read by the real adapter over a fake network; then the simulator's. */
  type Body = Record<string, unknown> | 'unreachable';
  function answering(...bodies: Body[]) {
    const simulated = provider.collect.bind(provider);
    const queue = [...bodies];
    return vi.spyOn(provider, 'collect').mockImplementation(async (request) => {
      const next = queue.shift();
      if (next === undefined) return simulated(request);
      if (next === 'unreachable') throw new ProviderUnreachable('timeout');
      const answer = { MONT: request.amountXaf, ...next, ...(next.ETAT === 200 ? { IDOPER: `${String(next.IDOPER)}${request.partnerRef}` } : {}) };
      return new MmgateProvider('fake-partner-token', 'https://mmgate.example', async () => ({ text: async () => JSON.stringify(answer) })).collect(request);
    });
  }
  const DOUBLE = { ETAT: 600, codeInterpretation: 'DOUBLON_OPERATION_PROBABLE', requiresConfirmDuplicate: true };
  /** Accepted, then refused (`refused`) or paid (`pays`) at the job's reads. */
  const accepted = (script: 'refused' | 'pays') => ({ ETAT: 200, IDOPER: `SIM-${script}-` });
  const sentAs = (spy: ReturnType<typeof answering>) => spy.mock.calls.map(([request]) => request.confirmDuplicate);

  describe('this order’s own 600', () => {
    it('criterion 1: the page is told the time left, on the server’s count, and that another number can pay', async () => {
      const order = await pending('screen');
      const asked = await pay(order, DUPLICATE).expect(202);
      expect(asked.body).toMatchObject({ state: 'FAILED', failure: 'DUPLICATE', duplicate: { step: 'WAIT', canPayOther: true, other: null } });
      expect(asked.body.duplicate.secondsLeft).toBeLessThanOrEqual(300);
      expect(asked.body.duplicate.secondsLeft).toBeGreaterThan(290);
      await age(order.id, 100 * SECOND);
      const later = (await current(order).expect(200)).body.duplicate;
      expect(later.secondsLeft).toBeLessThanOrEqual(200);
      expect(later.secondsLeft).toBeGreaterThan(190);
      // Nothing of a duplicate on another refusal.
      const refused = await pending('screen-refused');
      await pay(refused, REFUSES).expect(202);
      await settle();
      expect((await current(refused).expect(200)).body).toMatchObject({ failure: 'REFUSED', duplicate: null });
    });

    it('criterion 1: the 5 minutes are counted from and on the database’s clock, whatever the app’s says', async () => {
      const fast = await pending('clock-fast');
      const asked = await offClock(10 * MINUTE, () => pay(fast, DUPLICATE).expect(202));
      const readFast = await offClock(10 * MINUTE, () => current(fast).expect(200));
      for (const { body } of [asked, readFast, await current(fast).expect(200)]) {
        expect(body.duplicate.step).toBe('WAIT');
        about(body.duplicate.secondsLeft, 300);
      }
      // The 600 written by an instance 10 minutes behind: its wait is not over.
      const slow = await pending('clock-slow');
      // Its clock set off only once signed in: the answer is written by it.
      const simulated = provider.collect.bind(provider);
      vi.spyOn(provider, 'collect').mockImplementationOnce(async (request) => {
        const answer = await simulated(request);
        vi.useFakeTimers({ toFake: ['Date'], now: new Date(Date.now() - 10 * MINUTE) });
        return answer;
      });
      await pay(slow, DUPLICATE).expect(202);
      vi.useRealTimers();
      expect((await pay(slow, DUPLICATE, { confirmDuplicate: true }).expect(409)).body.error.code).toBe('PAYMENT_DUPLICATE_WAIT');
    });

    it('the journal line is written with the operation it let go: when it cannot be, nothing is written nor sent', async () => {
      const order = await pending('journal-down');
      await pay(order, DUPLICATE).expect(202);
      await age(order.id, 5 * MINUTE);
      const before = await operations(order.id);
      const sent = vi.spyOn(provider, 'collect');
      const journal = vi.spyOn(app.get(AuditService), 'record').mockRejectedValueOnce(new Error('the journal is down'));
      await pay(order, DUPLICATE, { confirmDuplicate: true }).expect(500);
      expect(journal).toHaveBeenCalledTimes(1);
      expect(sent).not.toHaveBeenCalled();
      expect(await operations(order.id)).toEqual(before);
      expect(await confirmedLines(order.id)).toEqual([]);
    });

    it('a 600 with fields we did not expect keeps its place for the number: a phone may have been asked', async () => {
      const before = process.env.PAYMENT_NUMBER_LIMIT;
      process.env.PAYMENT_NUMBER_LIMIT = '';
      try {
        const [first, second] = await two('odd-limit');
        const sent = answering({ ETAT: 600, IDOPER: 'SOMEBODY-ELSE' }, accepted('refused'), accepted('refused'), accepted('pays'));
        // A number no other test asks: one account may ask it 3 times an hour.
        const number = '671731490';
        await pay(first, number).expect(202);
        for (let tried = 0; tried < 2; tried++) {
          await pay(second, number).expect(202);
          await settle();
        }
        expect((await pay(second, number).expect(429)).body.error.details).toEqual({ limit: 'payingNumber' });
        expect(sent).toHaveBeenCalledTimes(3);
      } finally {
        process.env.PAYMENT_NUMBER_LIMIT = before;
      }
    });

    it('the page is told how long this payment’s number, and an Orange one, can still be asked', async () => {
      const order = await pending('askable');
      await pay(order, DUPLICATE).expect(202);
      // MTN needs 2 minutes of reservation, Orange 4.
      await endHold(order.id, 6 * MINUTE);
      const six = (await current(order).expect(200)).body.duplicate;
      about(six.askSecondsLeft, 240);
      about(six.orangeSecondsLeft, 120);
      await endHold(order.id, 3 * MINUTE);
      const three = (await current(order).expect(200)).body.duplicate;
      about(three.askSecondsLeft, 60);
      expect(three.orangeSecondsLeft).toBe(0);
    });

    it('a 600 for another total is not the same request: no wait, no header (no story changes a total today: a guard)', async () => {
      const order = await pending('new-total');
      await pay(order, DUPLICATE).expect(202);
      await prisma.order.update({ where: { id: order.id }, data: { deliveryFeeXaf: 500, totalXaf: 14_000 + 500 + 1820 } });
      expect((await current(order).expect(200)).body).toMatchObject({ failure: 'DUPLICATE', duplicate: null });
      const sent = vi.spyOn(provider, 'collect');
      await pay(order, DUPLICATE).expect(202);
      expect(sent.mock.calls.map(([request]) => [request.amountXaf, request.confirmDuplicate])).toEqual([[16_320, undefined]]);
    });

    it('criterion 2: during the 5 minutes, 409 with the seconds left, confirmed or not, whatever the app’s clock says: nothing written nor sent', async () => {
      const order = await pending('wait');
      await pay(order, DUPLICATE).expect(202);
      const sent = vi.spyOn(provider, 'collect');
      const before = await operations(order.id);
      const waits = async (more: object) => {
        const refused = await pay(order, DUPLICATE, more).expect(409);
        expect(refused.body.error).toMatchObject({ code: 'PAYMENT_DUPLICATE_WAIT', details: { here: true, other: null } });
        expect(refused.body.error.details.secondsLeft).toBeLessThanOrEqual(300);
        expect(refused.body.error.details.secondsLeft).toBeGreaterThan(280);
      };
      await waits({});
      await waits({ confirmDuplicate: true });
      // An instance whose clock is 10 minutes ahead: the database's clock decides.
      vi.useFakeTimers({ toFake: ['Date'], now: new Date(Date.now() + 10 * MINUTE) });
      await waits({ confirmDuplicate: true });
      vi.useRealTimers();
      expect(sent).not.toHaveBeenCalled();
      expect(await operations(order.id)).toEqual(before);
    });

    it('criterion 3: the 5 minutes over: 409 without the confirmation; confirmed: one operation with the header, one journal line, the order paid', async () => {
      const order = await pending('confirm');
      await pay(order, DUPLICATE).expect(202);
      await age(order.id, 5 * MINUTE);
      expect((await current(order).expect(200)).body.duplicate).toEqual({ step: 'READY', secondsLeft: null, canPayOther: true, other: null, holdSecondsLeft: expect.any(Number), askSecondsLeft: expect.any(Number), orangeSecondsLeft: expect.any(Number) });
      const sent = vi.spyOn(provider, 'collect');
      for (const more of [{}, { confirmDuplicate: false }]) {
        const refused = await pay(order, DUPLICATE, more).expect(409);
        expect(refused.body.error).toMatchObject({ code: 'PAYMENT_DUPLICATE_CONFIRM', details: { here: true, secondsLeft: null, other: null } });
      }
      expect(sent).not.toHaveBeenCalled();
      expect(await confirmedLines(order.id)).toEqual([]);

      const [refusal] = await operations(order.id);
      const asked = await pay(order, DUPLICATE, { confirmDuplicate: true }).expect(202);
      expect(asked.body).toMatchObject({ state: 'WAITING_PHONE', duplicate: null });
      const [, confirmed] = await operations(order.id);
      expect(sent.mock.calls).toEqual([[{ msisdn: DUPLICATE, amountXaf: 15_820, partnerRef: confirmed!.id, confirmDuplicate: true }]]);
      const lines = await confirmedLines(order.id);
      expect(lines).toMatchObject([{ actorId: order.readerId, subjectType: 'Order', after: { orderRef: order.ref, amountXaf: 15_820, operationId: confirmed!.id, refusedOperationId: refusal!.id } }]);
      expect(Object.keys(lines[0]!.after as object).sort()).toEqual(['amountXaf', 'operationId', 'orderRef', 'refusedOperationId']);
      expect(inspect(lines, { depth: 10 })).not.toContain(DUPLICATE);
      expect(inspect(lines, { depth: 10 })).not.toContain('msisdn');

      await settle();
      expect(await statusOf(order.id)).toBe('PAID');
    });

    it('criterion 4: with no 600 before, or one for another number, the request leaves without the header; A, then B refused, then A: at once', async () => {
      const fresh = await pending('no-cause');
      const sent = answering(accepted('pays'));
      await pay(fresh, PAYS, { confirmDuplicate: true, confirmOther: { orderRef: 'BNH-0000-0000', state: 'OPEN' } }).expect(202);
      expect(sentAs(sent)).toEqual([undefined]);
      expect(await confirmedLines(fresh.id)).toEqual([]);
      sent.mockRestore();

      const order = await pending('a-b-a');
      const calls = answering(DOUBLE, accepted('refused'), accepted('pays'));
      await pay(order, PAYS).expect(202);
      // Another number goes at once, during A's wait.
      await pay(order, REFUSES, { confirmDuplicate: true }).expect(202);
      await settle();
      expect((await current(order).expect(200)).body).toMatchObject({ failure: 'REFUSED', duplicate: null });
      await pay(order, PAYS).expect(202);
      expect(calls).toHaveBeenCalledTimes(3);
      expect(sentAs(calls)).toEqual([undefined, undefined, undefined]);
      expect(await confirmedLines(order.id)).toEqual([]);
    });

    it('criterion 5: two tabs confirm at once: one operation, one header', async () => {
      const order = await pending('tabs');
      await pay(order, DUPLICATE).expect(202);
      await age(order.id, 5 * MINUTE);
      const sent = vi.spyOn(provider, 'collect');
      const answers = await Promise.all([pay(order, DUPLICATE, { confirmDuplicate: true }), pay(order, DUPLICATE, { confirmDuplicate: true })]);
      expect(answers.map((a) => a.status)).toEqual([202, 202]);
      expect(sent).toHaveBeenCalledTimes(1);
      expect(sentAs(sent)).toEqual([true]);
      expect((await operations(order.id)).map((o) => o.state)).toEqual(['CANCELLED', 'ACCEPTED']);
      expect(await confirmedLines(order.id)).toHaveLength(1);
    });

    it('criterion 5: a confirmed request answered 600 starts a new wait; one that times out is unknown and never sent again', async () => {
      const again = await pending('again');
      const sent = answering(DOUBLE, DOUBLE);
      await pay(again, PAYS).expect(202);
      await age(again.id, 5 * MINUTE);
      const second = await pay(again, PAYS, { confirmDuplicate: true }).expect(202);
      expect(second.body.duplicate.step).toBe('WAIT');
      expect(second.body.duplicate.secondsLeft).toBeGreaterThan(290);
      expect(sentAs(sent)).toEqual([undefined, true]);
      expect((await pay(again, PAYS, { confirmDuplicate: true }).expect(409)).body.error.code).toBe('PAYMENT_DUPLICATE_WAIT');
      sent.mockRestore();

      const lost = await pending('lost');
      const calls = answering(DOUBLE, 'unreachable');
      await pay(lost, PAYS).expect(202);
      await age(lost.id, 5 * MINUTE);
      expect((await pay(lost, PAYS, { confirmDuplicate: true }).expect(202)).body).toMatchObject({ state: 'CHECKING', duplicate: null });
      expect((await pay(lost, PAYS, { confirmDuplicate: true }).expect(202)).body.state).toBe('CHECKING');
      expect(calls).toHaveBeenCalledTimes(2);
      expect((await operations(lost.id)).map((o) => o.state)).toEqual(['CANCELLED', 'UNKNOWN']);
    });

    it('criterion 9: a 600 with fields we did not expect: no countdown, no confirmation until the reservation ends', async () => {
      const order = await pending('odd');
      const sent = answering({ ETAT: 600, IDOPER: 'SOMEBODY-ELSE' });
      expect((await pay(order, PAYS).expect(202)).body.duplicate).toEqual({ step: 'CLOSED', secondsLeft: null, canPayOther: true, other: null, holdSecondsLeft: expect.any(Number), askSecondsLeft: expect.any(Number), orangeSecondsLeft: expect.any(Number) });
      await age(order.id, 6 * MINUTE);
      expect((await current(order).expect(200)).body.duplicate.step).toBe('CLOSED');
      expect((await pay(order, PAYS, { confirmDuplicate: true }).expect(409)).body.error.code).toBe('PAYMENT_DUPLICATE_WAIT');
      expect(sent).toHaveBeenCalledTimes(1);
      await pay(order, REFUSES).expect(202);
    });

    it('a 600 with fields we did not expect keeps its number whatever the amount: a phone may have been asked', async () => {
      const order = await pending('odd-total');
      // Its own address: the file's other calls come near the 120 a minute one address may make to a route.
      const payFrom = (msisdn: string, more: object = {}) => pay(order, msisdn, more).set('x-binah-client-ip', '203.0.113.11').set('x-binah-edge', 'test-only-edge-proof');
      const sent = answering({ ETAT: 600, IDOPER: 'SOMEBODY-ELSE' });
      await payFrom(PAYS).expect(202);
      await prisma.order.update({ where: { id: order.id }, data: { deliveryFeeXaf: 500, totalXaf: 14_000 + 500 + 1820 } });
      expect((await current(order).expect(200)).body).toMatchObject({ failure: 'DUPLICATE', duplicate: { step: 'CLOSED' } });
      expect((await payFrom(PAYS, { confirmDuplicate: true }).expect(409)).body.error).toMatchObject({ code: 'PAYMENT_DUPLICATE_WAIT', details: { here: true } });
      expect(sent).toHaveBeenCalledTimes(1);
      // Another number is not held.
      await payFrom(REFUSES).expect(202);
    });

    it('criterion 9: a reservation too short for the wait: CLOSED; under 2 minutes, no other number either', async () => {
      const order = await pending('short');
      await pay(order, DUPLICATE).expect(202);
      await endHold(order.id, 6 * MINUTE);
      expect((await current(order).expect(200)).body.duplicate).toEqual({ step: 'CLOSED', secondsLeft: null, canPayOther: true, other: null, holdSecondsLeft: expect.any(Number), askSecondsLeft: expect.any(Number), orangeSecondsLeft: expect.any(Number) });
      await endHold(order.id, 90 * SECOND);
      // What the page counts down to read again: the reservation's seconds, on the server's clock.
      const { holdSecondsLeft } = (await current(order).expect(200)).body.duplicate;
      expect(holdSecondsLeft).toBeLessThanOrEqual(90);
      expect(holdSecondsLeft).toBeGreaterThan(80);
      expect((await current(order).expect(200)).body.duplicate).toEqual({ step: 'CLOSED', secondsLeft: null, canPayOther: false, other: null, holdSecondsLeft: expect.any(Number), askSecondsLeft: expect.any(Number), orangeSecondsLeft: expect.any(Number) });
    });

    it('a dying reservation is never told to wait; a suspended shop is said before the wait', async () => {
      const order = await pending('dying');
      await pay(order, DUPLICATE).expect(202);
      await endHold(order.id, MINUTE);
      expect((await pay(order, DUPLICATE).expect(409)).body.error.code).toBe('PAYMENT_TOO_LATE');
      await endHold(order.id);
      expect((await pay(order, DUPLICATE, { confirmDuplicate: true }).expect(409)).body.error.code).toBe('ORDER_NOT_PAYABLE');

      const closed = await world.shop('Feuillets fermés');
      const reader = await world.reader('suspended');
      const copy = await world.copy(closed.id, 2, 7000);
      await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 2 }).expect(200);
      const { body } = await world.orderPickup(reader.cookie).expect(201);
      const suspended = { cookie: reader.cookie, ref: body.ref as string };
      await pay(suspended, DUPLICATE).expect(202);
      await prisma.store.update({ where: { id: closed.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
      expect((await pay(suspended, DUPLICATE).expect(409)).body.error.code).toBe('ORDER_SHOP_UNAVAILABLE');
    });

    it('criterion 10: the order over or cancelled: no screen of a wait, and nothing left to confirm', async () => {
      const over = await pending('over');
      await pay(over, DUPLICATE).expect(202);
      await endHold(over.id);
      expect((await current(over).expect(200)).body).toMatchObject({ state: 'FAILED', failure: 'DUPLICATE', orderEnded: true, duplicate: null });

      const cancelled = await pending('cancelled');
      await pay(cancelled, DUPLICATE).expect(202);
      await http().post(`/v1/orders/${cancelled.ref}/cancel`).set('Cookie', cancelled.cookie).expect(200);
      expect((await current(cancelled).expect(200)).body).toMatchObject({ failure: 'DUPLICATE', orderEnded: true, duplicate: null });
      expect((await pay(cancelled, DUPLICATE, { confirmDuplicate: true }).expect(409)).body.error.code).toBe('ORDER_NOT_PAYABLE');
    });

    it('criterion 12: refused, then a 600, then a confirmation, with one number: a place is left for one more try', async () => {
      const before = process.env.PAYMENT_NUMBER_LIMIT;
      process.env.PAYMENT_NUMBER_LIMIT = '';
      try {
        const order = await pending('limit');
        const sent = answering(accepted('refused'), DOUBLE, accepted('refused'), accepted('pays'));
        // A number no other test asks: its places are counted in the API's memory.
        const number = '671731480';
        await pay(order, number).expect(202);
        await settle();
        await pay(order, number).expect(202);
        await age(order.id, 5 * MINUTE);
        await pay(order, number, { confirmDuplicate: true }).expect(202);
        await settle();
        await pay(order, number).expect(202);
        expect(sent).toHaveBeenCalledTimes(4);
      } finally {
        process.env.PAYMENT_NUMBER_LIMIT = before;
      }
    });

    it('criterion 13: an Orange number is confirmed only with the box ticked', async () => {
      const order = await pending('orange');
      const orange = (more: object) => send(order.cookie, order.ref, { operator: 'ORANGE', msisdn: '690731446', ...more });
      await orange({ consent: true }).expect(202);
      await age(order.id, 5 * MINUTE);
      const sent = vi.spyOn(provider, 'collect');
      expect((await orange({ confirmDuplicate: true }).expect(422)).body.error.code).toBe('PAYMENT_CONSENT_REQUIRED');
      expect(sent).not.toHaveBeenCalled();
      expect((await orange({ confirmDuplicate: true, consent: true }).expect(202)).body).toMatchObject({ state: 'WAITING_PHONE', dial: { step: 'OPEN' } });
      expect(sentAs(sent)).toEqual([true]);
    });

    it('the two fields are validated, and another reader’s order is not found', async () => {
      const order = await pending('fields');
      await pay(order, DUPLICATE).expect(202);
      await age(order.id, 5 * MINUTE);
      const sent = vi.spyOn(provider, 'collect');
      for (const more of [
        { confirmDuplicate: 'true' },
        { confirmDuplicate: 1 },
        { confirmOther: true },
        { confirmOther: 'BNH-1512-0001' },
        { confirmOther: [] },
        { confirmOther: {} },
        { confirmOther: { orderRef: 'BNH-1512-0001' } },
        { confirmOther: { orderRef: 'BNH-1512-0001', state: 'PAID' } },
        { confirmOther: { orderRef: 7, state: 'OPEN' } },
        { confirmOther: { orderRef: 'BNH-1512-0001', state: 'OPEN', msisdn: DUPLICATE } },
      ])
        await pay(order, DUPLICATE, more).expect(400);
      const stranger = await world.reader('stranger');
      await send(stranger.cookie, order.ref, { operator: 'MTN', msisdn: DUPLICATE, confirmDuplicate: true }).expect(404);
      expect(sent).not.toHaveBeenCalled();
    });
  });

  describe('the same request on another order of the account', () => {
    it('the 409 of a wait says whether this order can still be paid once it is over, on the reservation and the operator’s minimum', async () => {
      const [first, second] = await two('after-wait');
      await pay(first, PAYS).expect(202);
      const details = async (msisdn: string) => (await pay(second, msisdn).expect(409)).body.error;
      // 15 minutes of reservation, 10 of wait: 5 are left.
      expect(await details(PAYS)).toMatchObject({ code: 'PAYMENT_DUPLICATE_WAIT', details: { payableAfterWait: true } });
      // 1 minute would be left after the wait: under MTN's 2.
      await endHold(second.id, 11 * MINUTE);
      expect((await details(PAYS)).details.payableAfterWait).toBe(false);
      // 3 minutes: enough for MTN, not for Orange's 4 (the number says the operator).
      await endHold(second.id, 13 * MINUTE);
      expect((await details(PAYS)).details.payableAfterWait).toBe(true);
      const [mine, next] = await two('after-wait-om');
      const om = { operator: 'ORANGE', consent: true };
      await pay(mine, '690000000', om).expect(202);
      await endHold(next.id, 13 * MINUTE);
      expect((await pay(next, '690000000', om).expect(409)).body.error.details.payableAfterWait).toBe(false);
    });

    it('the 409 of a wait says how long an Orange number can still be asked', async () => {
      const [first, second] = await two('after-wait-orange');
      await pay(first, PAYS).expect(202);
      await endHold(second.id, 13 * MINUTE);
      about((await pay(second, PAYS).expect(409)).body.error.details.orangeSecondsLeft, 540);
      await endHold(second.id, 3 * MINUTE);
      expect((await pay(second, PAYS).expect(409)).body.error.details.orangeSecondsLeft).toBe(0);
    });

    it('the amount asked of the provider is the one read under the lock, not the one read before it', async () => {
      const order = await pending('amount');
      // The total changes between the read that finds the order and « Payer »'s transaction (no story does that today: a guard).
      const transaction = prisma.$transaction.bind(prisma) as (run: unknown) => Promise<unknown>;
      const change = vi.spyOn(prisma, '$transaction').mockImplementationOnce((async (run: unknown) => {
        await prisma.order.update({ where: { id: order.id }, data: { deliveryFeeXaf: 500, totalXaf: 14_000 + 500 + 1820 } });
        return transaction(run);
      }) as never);
      const sent = vi.spyOn(provider, 'collect');
      const asked = await pay(order, PAYS).expect(202);
      expect(change).toHaveBeenCalled();
      expect(sent.mock.calls.map(([request]) => request.amountXaf)).toEqual([16_320]);
      expect(asked.body.amountXaf).toBe(16_320);
      expect((await prisma.paymentIntent.findFirstOrThrow({ where: { orderId: order.id } })).amountXaf).toBe(16_320);
    });

    it.each([
      ['under way (…0)', PAYS],
      ['unknown (…9)', TIMES_OUT],
    ])('criterion 6: %s less than 10 minutes ago: 409 naming that order, confirmed or not, and nothing is written', async (_label, number) => {
      const [first, second] = await two(`live-${number.slice(-1)}`);
      await pay(first, number).expect(202);
      const sent = vi.spyOn(provider, 'collect');
      const other = { orderRef: first.ref, state: 'OPEN' };
      for (const more of [{}, { confirmDuplicate: true }, { confirmDuplicate: true, confirmOther: other }]) {
        const refused = await pay(second, number, more).expect(409);
        expect(refused.body.error).toMatchObject({ code: 'PAYMENT_DUPLICATE_WAIT', details: { here: false, other } });
        expect(refused.body.error.details.secondsLeft).toBeLessThanOrEqual(600);
        expect(refused.body.error.details.secondsLeft).toBeGreaterThan(580);
      }
      expect(sent).not.toHaveBeenCalled();
      expect(await prisma.paymentIntent.count({ where: { orderId: second.id } })).toBe(0);
      // Another number pays at once.
      await pay(second, '671731450').expect(202);
      expect(sentAs(sent)).toEqual([undefined]);
    });

    it('criterion 6: with its own 600 too: the later end; order 1 refused: those 10 minutes no longer hold order 2, its own wait still does', async () => {
      const [first, second] = await two('live-own');
      const sent = answering(DOUBLE, accepted('refused'));
      await pay(second, PAYS).expect(202);
      await pay(first, PAYS).expect(202);
      const other = { orderRef: first.ref, state: 'OPEN' };
      const refused = await pay(second, PAYS, { confirmDuplicate: true }).expect(409);
      expect(refused.body.error).toMatchObject({ code: 'PAYMENT_DUPLICATE_WAIT', details: { here: true, other } });
      expect(refused.body.error.details.secondsLeft).toBeGreaterThan(580);
      const page = (await current(second).expect(200)).body.duplicate;
      expect(page).toMatchObject({ step: 'WAIT', canPayOther: true, other });
      expect(page.secondsLeft).toBeGreaterThan(580);

      await settle();
      const own = await pay(second, PAYS, { confirmDuplicate: true }).expect(409);
      expect(own.body.error).toMatchObject({ code: 'PAYMENT_DUPLICATE_WAIT', details: { here: true, other: null } });
      expect(own.body.error.details.secondsLeft).toBeLessThanOrEqual(300);
      await age(second.id, 5 * MINUTE);
      expect((await current(second).expect(200)).body.duplicate).toEqual({ step: 'READY', secondsLeft: null, canPayOther: true, other: null, holdSecondsLeft: expect.any(Number), askSecondsLeft: expect.any(Number), orangeSecondsLeft: expect.any(Number) });
      expect(sent).toHaveBeenCalledTimes(2);
    });

    it('criterion 6: order 1 refused and no 600 of its own: order 2 is asked at once', async () => {
      const [first, second] = await two('refused-first');
      await pay(first, REFUSES).expect(202);
      await settle();
      const sent = vi.spyOn(provider, 'collect');
      await pay(second, REFUSES).expect(202);
      expect(sentAs(sent)).toEqual([undefined]);
    });

    it('criterion 7: older than 10 minutes and not final: confirmed by name, without the header; with order 2’s own 600, with it', async () => {
      const [first, second] = await two('old');
      await pay(first, PAYS).expect(202);
      await age(first.id, 11 * MINUTE);
      const other = { orderRef: first.ref, state: 'OPEN' };
      const sent = vi.spyOn(provider, 'collect');
      for (const more of [{}, { confirmDuplicate: true }, { confirmOther: other }, { confirmDuplicate: true, confirmOther: { orderRef: first.ref, state: 'RECEIVED' } }, { confirmDuplicate: true, confirmOther: { orderRef: second.ref, state: 'OPEN' } }]) {
        const refused = await pay(second, PAYS, more).expect(409);
        expect(refused.body.error).toMatchObject({ code: 'PAYMENT_DUPLICATE_CONFIRM', details: { here: false, secondsLeft: null, other } });
      }
      expect(sent).not.toHaveBeenCalled();
      await pay(second, PAYS, { confirmDuplicate: true, confirmOther: other }).expect(202);
      expect(sentAs(sent)).toEqual([undefined]);
      const lines = await confirmedLines(second.id);
      expect(lines).toMatchObject([{ actorId: second.readerId, after: { orderRef: second.ref, amountXaf: 15_820, otherOrderRef: first.ref, otherState: 'OPEN' } }]);
      expect(lines[0]!.after).not.toHaveProperty('refusedOperationId');
      expect(inspect(lines, { depth: 10 })).not.toContain(PAYS);

      // Order 2 with its own 600 while order 1 is still not final: both are confirmed at once.
      const [third, fourth] = await two('old-own');
      sent.mockRestore();
      const calls = answering(DOUBLE, accepted('pays'));
      await pay(fourth, PAYS).expect(202);
      await pay(third, PAYS).expect(202);
      await age(third.id, 11 * MINUTE);
      await age(fourth.id, 5 * MINUTE);
      const named = { orderRef: third.ref, state: 'OPEN' };
      expect((await current(fourth).expect(200)).body.duplicate).toMatchObject({ step: 'READY', other: named });
      await pay(fourth, PAYS, { confirmDuplicate: true, confirmOther: named }).expect(202);
      expect(sentAs(calls)).toEqual([undefined, undefined, true]);
    });

    it('criterion 7: received less than 10 minutes ago: confirmed by name; what changed in between is asked again', async () => {
      const [first, second] = await two('received');
      await pay(first, PAYS).expect(202);
      await age(first.id, 12 * MINUTE);
      const shown = { orderRef: first.ref, state: 'OPEN' };
      expect((await pay(second, PAYS).expect(409)).body.error.details.other).toEqual(shown);
      // Order 1's money arrives before she confirms (asked 12 minutes ago, it is read every 30 s).
      await pollIn(6_000);
      await pollIn(MINUTE);
      expect(await statusOf(first.id)).toBe('PAID');
      const sent = vi.spyOn(provider, 'collect');
      const refused = await pay(second, PAYS, { confirmDuplicate: true, confirmOther: shown }).expect(409);
      const now = { orderRef: first.ref, state: 'RECEIVED' };
      expect(refused.body.error).toMatchObject({ code: 'PAYMENT_DUPLICATE_CONFIRM', details: { here: false, other: now } });
      expect(sent).not.toHaveBeenCalled();
      await pay(second, PAYS, { confirmDuplicate: true, confirmOther: now }).expect(202);
      expect(sentAs(sent)).toEqual([undefined]);
    });

    it('criterion 7: asked more than 24 hours ago: no question', async () => {
      const [first, second] = await two('day');
      await pay(first, TIMES_OUT).expect(202);
      await age(first.id, 24 * HOUR + MINUTE);
      const sent = vi.spyOn(provider, 'collect');
      await pay(second, TIMES_OUT).expect(202);
      expect(sent).toHaveBeenCalledTimes(1);
    });

    it('another total or another number is not the same request', async () => {
      const reader = await world.reader('other-total');
      const first = await orderOf(reader);
      const dearer = await orderOf(reader, 8000);
      const third = await orderOf(reader);
      await pay(first, PAYS).expect(202);
      await pay(dearer, PAYS).expect(202);
      await pay(third, '671731460').expect(202);
    });

    it('criterion 8: two orders paid at the same moment: one operation is written and sent, the other call is a 409', { timeout: 90_000 }, async () => {
      const sent = vi.spyOn(provider, 'collect');
      for (let round = 0; round < 10; round++) {
        const [first, second] = await two(`race-${round}`);
        const number = `67173${String(round).padStart(3, '0')}0`;
        sent.mockClear();
        const answers = await Promise.all([pay(first, number), pay(second, number)]);
        expect(answers.map((a) => a.status).sort((a, b) => a - b)).toEqual([202, 409]);
        expect(answers.find((a) => a.status === 409)!.body.error.code).toBe('PAYMENT_DUPLICATE_WAIT');
        expect(sent).toHaveBeenCalledTimes(1);
        expect((await operations(first.id)).length + (await operations(second.id)).length).toBe(1);
      }
    });

    it('criterion 8: another account’s request is never looked for nor mentioned, its MMGate refusal included', async () => {
      const theirs = await pending('their-account');
      const mine = await pending('my-account');
      await pay(theirs, PAYS).expect(202);
      const sent = answering(DOUBLE);
      const answer = await pay(mine, PAYS).expect(202);
      expect(answer.body.duplicate).toMatchObject({ step: 'WAIT', other: null });
      expect(answer.text).not.toContain(theirs.ref);
      const refused = await pay(mine, PAYS).expect(409);
      expect(refused.body.error.details).toMatchObject({ here: true, other: null });
      expect(refused.text).not.toContain(theirs.ref);
      expect((await current(mine).expect(200)).text).not.toContain(theirs.ref);
      expect(sent).toHaveBeenCalledTimes(1);

      // At the same moment, two accounts: both are sent.
      sent.mockRestore();
      const [one, another] = [await pending('pair-a'), await pending('pair-b')];
      const both = vi.spyOn(provider, 'collect');
      const answers = await Promise.all([pay(one, '671731470'), pay(another, '671731470')]);
      expect(answers.map((a) => a.status)).toEqual([202, 202]);
      expect(answers[0]!.text).not.toContain(another.ref);
      expect(answers[1]!.text).not.toContain(one.ref);
      expect(both).toHaveBeenCalledTimes(2);
    });
  });

  // Story 08-04: kept last, so it reads what every test above left.
  it('the ledger is what the orders and payments of this file say (story 08-04)', async () => {
    const orders = await prisma.order.findMany({ where: { store: { slug: { startsWith: PREFIX } } }, select: { id: true } });
    expect((await expectLedger(prisma, orders.map((o) => o.id))).successes).toBeGreaterThan(0);
  });
});
