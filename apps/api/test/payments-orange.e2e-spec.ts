import { type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { inspect } from 'node:util';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ErrorReporter } from '../src/common/reporting/error-reporter.js';
import { MmgateProvider, PAYMENT_PROVIDER, type PaymentProvider, PaymentPoller } from '../src/payments/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';
import { expectLedger, forgetLedger } from './fixtures/ledger-world.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'orange-e2e-';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** The simulated provider's code; `%23` is how it reads inside a link. */
const CODE = '#150*47*000000#';
const DIGITS = '47*000000';

describe('a reader pays with Orange Money (story 08-02), through the simulated provider', () => {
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

  afterEach(() => {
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

  async function pending(label: string, at: { id: string } = shop) {
    const reader = await world.reader(label);
    const copy = await world.copy(at.id, 2, 7000);
    await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 2 }).expect(200);
    const { body } = await world.orderPickup(reader.cookie).expect(201);
    const { id } = await prisma.order.findUniqueOrThrow({ where: { ref: body.ref }, select: { id: true } });
    return { cookie: reader.cookie, ref: body.ref as string, id };
  }
  const send = (cookie: string, ref: string, body: object) => http().post(`/v1/orders/${ref}/payments`).set('Cookie', cookie).send(body);
  const pay = (cookie: string, ref: string, msisdn: string, operator = 'ORANGE', consent: unknown = true) => send(cookie, ref, { operator, msisdn, consent });
  const current = (cookie: string, ref: string) => http().get(`/v1/orders/${ref}/payments/current`).set('Cookie', cookie);
  const operations = (orderId: string) => prisma.providerOperation.findMany({ where: { intent: { orderId } }, orderBy: { createdAt: 'asc' } });
  const operatorOfIntent = async (orderId: string) => (await prisma.paymentIntent.findFirstOrThrow({ where: { orderId }, select: { operator: true } })).operator;
  const statusOf = async (id: string) => (await prisma.order.findUniqueOrThrow({ where: { id }, select: { status: true } })).status;
  const pollIn = (ms: number) => poller.poll(() => new Date(Date.now() + ms));
  const unusable = () => captured.mock.calls.filter(([, context]) => context.errorCode === 'PROVIDER_DIAL_CODE_UNUSABLE');
  /** As if « Payer » had been `ms` ago: the operation and its time to dial moved back together. */
  async function age(orderId: string, ms: number) {
    for (const operation of await operations(orderId))
      await prisma.providerOperation.update({
        where: { id: operation.id },
        data: { createdAt: new Date(operation.createdAt.getTime() - ms), ...(operation.dialUntil ? { dialUntil: new Date(operation.dialUntil.getTime() - ms) } : {}) },
      });
  }
  /** The order's reservation, over since a minute, or ending `left` ms from now. */
  async function endHold(orderId: string, left = -MINUTE) {
    const past = { createdAt: new Date(Date.now() - HOUR), expiresAt: new Date(Date.now() + left) };
    await prisma.stockReservation.updateMany({ where: { holderRef: orderId }, data: past });
    await prisma.order.update({ where: { id: orderId }, data: { createdAt: past.createdAt, holdExpiresAt: past.expiresAt } });
  }
  /** `collect` answered by the real adapter over a fake network: MMGate's body as the study describes it (§4.1). */
  const answering = (body: Record<string, unknown>, meanwhile: () => Promise<unknown> = async () => {}) =>
    vi.spyOn(provider, 'collect').mockImplementation(async (request) => {
      await meanwhile();
      const answer = { ETAT: 200, IDOPER: `SIM-dialed-${request.partnerRef}`, MONT: request.amountXaf, ...body };
      return new MmgateProvider('fake-partner-token', 'https://mmgate.example', async () => ({ text: async () => JSON.stringify(answer) })).collect(request);
    });
  const orangeBody = (over: Record<string, unknown> = {}) => ({ MODE_ORANGE: 'CLIENT_INITIE', USSD_CLIENT: CODE, TEL_URI: `tel:${encodeURIComponent(CODE)}`, MONTANT_A_COMPOSER: 15_820, CLIENT_VALIDATION_SEC: 180, ...over });

  it('criterion 1: without the box ticked: 422, no row, nothing sent, whatever the operator is called', async () => {
    const order = await pending('consent');
    const sent = vi.spyOn(provider, 'collect');
    for (const body of [
      { operator: 'ORANGE', msisdn: '690000100' },
      { operator: 'ORANGE', msisdn: '690000100', consent: false },
      { operator: 'MTN', msisdn: '690000100' },
      { operator: 'MTN', msisdn: '+237 6 55 00 01 00' },
      { operator: 'ORANGE', msisdn: '620000100' },
    ]) {
      expect((await send(order.cookie, order.ref, body).expect(422)).body.error.code).toBe('PAYMENT_CONSENT_REQUIRED');
    }
    for (const consent of ['true', 1, 'yes']) await pay(order.cookie, order.ref, '690000100', 'ORANGE', consent).expect(400);
    expect(sent).not.toHaveBeenCalled();
    expect(await prisma.paymentIntent.count({ where: { orderId: order.id } })).toBe(0);
  });

  it('criterion 2: …0: the code and at most 180 s, then paid by the job, the code erased', async () => {
    const order = await pending('pays');
    const asked = await pay(order.cookie, order.ref, '690000200').expect(202);
    expect(asked.body).toMatchObject({ state: 'WAITING_PHONE', operator: 'ORANGE', dial: { step: 'OPEN', code: CODE } });
    expect(asked.body.dial.secondsLeft).toBeLessThanOrEqual(180);
    expect(asked.body.dial.secondsLeft).toBeGreaterThan(170);
    const [accepted] = await operations(order.id);
    expect(accepted).toMatchObject({ state: 'ACCEPTED', dialCode: CODE, raw: { kind: 'accepted' } });
    expect(accepted!.dialUntil!.getTime() - accepted!.createdAt.getTime()).toBe(180_000);

    for (let read = 1; read <= 7; read++) await pollIn(read * 6_000);
    expect(await statusOf(order.id)).toBe('PAID');
    expect((await current(order.cookie, order.ref).expect(200)).body).toMatchObject({ state: 'PAID', dial: null });
    expect((await operations(order.id))[0]).toMatchObject({ state: 'SUCCEEDED', dialCode: null });
  });

  it.each([
    ['an Orange number sent as MTN', '690000300', 'MTN', 'ORANGE'],
    ['an MTN number sent as ORANGE', '671000300', 'ORANGE', 'MTN'],
    ['an unknown number sent as MTN', '620000300', 'MTN', 'MTN'],
    ['an unknown number sent as ORANGE', '660000300', 'ORANGE', 'ORANGE'],
  ])('criterion 3: %s: the intent’s operator', async (name, msisdn, sent, expected) => {
    const order = await pending(`operator-${msisdn}-${sent.toLowerCase()}`);
    const answer = await pay(order.cookie, order.ref, msisdn, sent).expect(202);
    expect(answer.body.operator).toBe(expected);
    expect(await operatorOfIntent(order.id)).toBe(expected);
    if (expected === 'MTN') expect(answer.body.dial).toBeNull();
  });

  it('the order ended before the provider answered: followed, no code kept, nothing alerted', async () => {
    const order = await pending('ended-before-answer');
    answering(orangeBody(), async () => {
      await endHold(order.id);
      await prisma.order.update({ where: { id: order.id }, data: { status: 'PAYMENT_EXPIRED' } });
    });
    const asked = await pay(order.cookie, order.ref, '690000900').expect(202);
    expect(asked.body).toMatchObject({ state: 'CHECKING', orderEnded: true, dial: null });
    expect((await operations(order.id))[0]).toMatchObject({ state: 'ACCEPTED', dialCode: null, dialUntil: null });
    expect(unusable()).toHaveLength(0);
  });

  it('criterion 3: an unknown number sent as MTN, answered with an Orange code: the Orange screen', async () => {
    const order = await pending('answered-orange');
    answering(orangeBody());
    const answer = await send(order.cookie, order.ref, { operator: 'MTN', msisdn: '685000300' }).expect(202);
    expect(answer.body).toMatchObject({ operator: 'ORANGE', dial: { step: 'OPEN', code: CODE } });
    expect(await operatorOfIntent(order.id)).toBe('ORANGE');
  });

  it('criterion 4: 100 seconds later, a reload or « Payer » again: the same code, about 80 seconds, one collection; another reader: 404', async () => {
    const order = await pending('again');
    const sent = vi.spyOn(provider, 'collect');
    await pay(order.cookie, order.ref, '690000400').expect(202);
    await age(order.id, 100_000);
    for (const answer of [await current(order.cookie, order.ref).expect(200), await pay(order.cookie, order.ref, '690000400').expect(202), await pay(order.cookie, order.ref, '655000401').expect(202)]) {
      expect(answer.body).toMatchObject({ msisdn: '690000400', dial: { step: 'OPEN', code: CODE } });
      expect(answer.body.dial.secondsLeft).toBeLessThanOrEqual(80);
      expect(answer.body.dial.secondsLeft).toBeGreaterThan(70);
    }
    expect(sent).toHaveBeenCalledTimes(1);
    const stranger = await world.reader('stranger');
    expect((await current(stranger.cookie, order.ref).expect(404)).text).not.toContain(DIGITS);
    await pay(stranger.cookie, order.ref, '690000400').expect(404);
  });

  it('two tabs at once: one operation, one code', async () => {
    const order = await pending('tabs');
    const sent = vi.spyOn(provider, 'collect');
    await Promise.all([pay(order.cookie, order.ref, '690000450'), pay(order.cookie, order.ref, '690000450'), pay(order.cookie, order.ref, '671000450', 'MTN')]);
    expect(sent).toHaveBeenCalledTimes(1);
    expect(await operations(order.id)).toHaveLength(1);
  });

  it('while the provider has not answered: ASKING, no claim that there is no code', async () => {
    const order = await pending('asking');
    let during: unknown;
    const real = provider.collect.bind(provider);
    vi.spyOn(provider, 'collect').mockImplementation(async (request) => {
      during = (await current(order.cookie, order.ref)).body;
      return real(request);
    });
    await pay(order.cookie, order.ref, '690000500').expect(202);
    expect(during).toMatchObject({ state: 'WAITING_PHONE', operator: 'ORANGE', dial: { step: 'ASKING', code: null, secondsLeft: null } });
  });

  it('criterion 5: the time over: no code, no second one; paid if the job then reads 400', async () => {
    const order = await pending('over');
    const sent = vi.spyOn(provider, 'collect');
    await pay(order.cookie, order.ref, '690000600').expect(202);
    await age(order.id, 181_000);
    const over = await current(order.cookie, order.ref).expect(200);
    expect(over.body).toMatchObject({ state: 'WAITING_PHONE', dial: { step: 'OVER', code: null, secondsLeft: null } });
    expect(over.text).not.toContain(DIGITS);
    expect((await pay(order.cookie, order.ref, '690000600').expect(202)).body.dial.step).toBe('OVER');
    expect(sent).toHaveBeenCalledTimes(1);
    // Past 2 minutes the job reads every 30 s.
    for (let read = 1; read <= 7; read++) await pollIn(read * 31_000);
    expect(await statusOf(order.id)).toBe('PAID');
  });

  it('criterion 6: …4, nobody dials: the reservation ends, the payment is still checked, the order ended', async () => {
    const order = await pending('ignored');
    await pay(order.cookie, order.ref, '690000704').expect(202);
    for (let read = 1; read <= 8; read++) await pollIn(read * 6_000);
    await endHold(order.id);
    expect((await current(order.cookie, order.ref).expect(200)).body).toMatchObject({ state: 'CHECKING', orderEnded: true, dial: null });
    // Past 24 h, the owner's review: the code is erased there too.
    expect((await operations(order.id))[0]!.dialCode).toBe(CODE);
    await pollIn(25 * HOUR);
    expect((await operations(order.id))[0]).toMatchObject({ state: 'REQUIRES_REVIEW', dialCode: null });
    expect((await current(order.cookie, order.ref).expect(200)).body).toMatchObject({ state: 'CHECKING', dial: null });
  });

  it('criterion 6: …3, refused: the code erased, and « Réessayer » starts a second operation', async () => {
    const order = await pending('refused');
    await pay(order.cookie, order.ref, '690000803').expect(202);
    await pollIn(6_000);
    await pollIn(12_000);
    expect((await current(order.cookie, order.ref).expect(200)).body).toMatchObject({ state: 'FAILED', failure: 'REFUSED', dial: null });
    expect((await operations(order.id))[0]).toMatchObject({ state: 'CANCELLED', dialCode: null });
    expect((await pay(order.cookie, order.ref, '690000800').expect(202)).body).toMatchObject({ state: 'WAITING_PHONE', dial: { step: 'OPEN' } });
    expect((await operations(order.id)).map((o) => o.state)).toEqual(['CANCELLED', 'ACCEPTED']);
  });

  it('criterion 7: …5, an amount to type that is not the order’s: no code, one alert with neither code nor number, still followed', async () => {
    const order = await pending('amount');
    const answer = await pay(order.cookie, order.ref, '690000905').expect(202);
    expect(answer.body).toMatchObject({ state: 'WAITING_PHONE', dial: { step: 'NONE', code: null, secondsLeft: null } });
    expect(answer.text).not.toContain(DIGITS);
    expect((await operations(order.id))[0]).toMatchObject({ state: 'ACCEPTED', dialCode: null, dialUntil: null });
    expect(unusable()).toHaveLength(1);
    const reported = inspect(captured.mock.calls, { depth: 10 });
    expect(reported).not.toContain(DIGITS);
    expect(reported).not.toContain('690000905');
    await pollIn(6_000);
    expect((await operations(order.id))[0]).toMatchObject({ state: 'PENDING', attempts: 1 });
    expect(unusable()).toHaveLength(1);
  });

  it.each([
    ['another character', orangeBody({ USSD_CLIENT: '#150*47*a#' }), '690001000'],
    ['two codes that disagree', orangeBody({ TEL_URI: 'tel:%23999%23' }), '690001001'],
    ['no amount', orangeBody({ MONTANT_A_COMPOSER: undefined }), '690001002'],
    ['no Orange field on a collection sent as Orange', {}, '690001007'],
  ])('criterion 7: %s: no code, one alert, followed', async (name, body, msisdn) => {
    const order = await pending(`unusable-${msisdn}`);
    answering(body);
    expect((await pay(order.cookie, order.ref, msisdn).expect(202)).body.dial).toEqual({ step: 'NONE', code: null, secondsLeft: null });
    expect((await operations(order.id))[0]).toMatchObject({ state: 'ACCEPTED', dialCode: null });
    expect(unusable()).toHaveLength(1);
  });

  it('criterion 8: 3 minutes of reservation left: Orange is too late and nothing is sent, MTN still goes', async () => {
    const order = await pending('late');
    await endHold(order.id, 3 * MINUTE);
    const sent = vi.spyOn(provider, 'collect');
    expect((await pay(order.cookie, order.ref, '690001100').expect(409)).body.error.code).toBe('PAYMENT_TOO_LATE');
    expect((await pay(order.cookie, order.ref, '690001100', 'MTN').expect(409)).body.error.code).toBe('PAYMENT_TOO_LATE');
    expect(sent).not.toHaveBeenCalled();
    expect(await prisma.paymentIntent.count({ where: { orderId: order.id } })).toBe(0);
    await pay(order.cookie, order.ref, '671001100', 'MTN').expect(202);
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('criterion 8: a code never stays open in the last minute of the reservation', async () => {
    const order = await pending('last-minute');
    await endHold(order.id, 150_000);
    answering(orangeBody());
    const answer = await send(order.cookie, order.ref, { operator: 'MTN', msisdn: '620001200' }).expect(202);
    expect(answer.body.dial.step).toBe('OPEN');
    expect(answer.body.dial.secondsLeft).toBeLessThanOrEqual(90);
    const { holdExpiresAt } = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { holdExpiresAt: true } });
    expect((await operations(order.id))[0]!.dialUntil).toEqual(new Date(holdExpiresAt.getTime() - MINUTE));
  });

  it('a shop suspended just before « Payer »: refused, nothing sent', async () => {
    const closed = await world.shop('Feuillets fermés');
    const order = await pending('suspended', closed);
    await prisma.store.update({ where: { id: closed.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
    const sent = vi.spyOn(provider, 'collect');
    expect((await pay(order.cookie, order.ref, '690001300').expect(409)).body.error.code).toBe('ORDER_SHOP_UNAVAILABLE');
    expect(sent).not.toHaveBeenCalled();
    expect(await prisma.paymentIntent.count({ where: { orderId: order.id } })).toBe(0);
  });

  it('the code is in nothing logged, reported, journalled nor kept from the answer', async () => {
    const order = await pending('secret');
    const lines: unknown[] = [];
    for (const level of ['log', 'warn', 'error', 'debug', 'verbose'] as const) vi.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => void lines.push(args));
    await pay(order.cookie, order.ref, '690001400').expect(202);
    await current(order.cookie, order.ref).expect(200);
    const [operation] = await operations(order.id);
    expect(JSON.stringify(operation!.raw)).not.toContain(DIGITS);
    for (let read = 1; read <= 7; read++) await pollIn(read * 6_000);
    const journal = await prisma.auditEntry.findMany({ where: { subjectId: order.id } });
    expect(journal.length).toBeGreaterThan(0);
    expect(inspect([lines, captured.mock.calls, journal], { depth: 10 })).not.toContain(DIGITS);
  });

  // Story 08-04: kept last, so it reads what every test above left.
  it('the ledger is what the orders and payments of this file say (story 08-04)', async () => {
    const orders = await prisma.order.findMany({ where: { store: { slug: { startsWith: PREFIX } } }, select: { id: true } });
    expect((await expectLedger(prisma, orders.map((o) => o.id))).successes).toBeGreaterThan(0);
  });
});
