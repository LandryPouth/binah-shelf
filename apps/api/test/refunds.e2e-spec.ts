import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { vi } from 'vitest';
import { configureApp } from '../src/app.setup.js';
import { AuditService } from '../src/audit/public/index.js';
import { ErrorReporter } from '../src/common/reporting/error-reporter.js';
import { OwnerDisputes } from '../src/disputes/public/index.js';
import { balanceOf, credit, debit, Ledger } from '../src/ledger/public/index.js';
import { OrderPayments } from '../src/orders/public/index.js';
import {
  databaseNow,
  DisbursementHooks,
  DisbursementJob,
  Disbursements,
  EscrowRelease,
  MmgateProvider,
  MONEY_OUT_CONFIG,
  type MoneyOutConfig,
  PAYMENT_PROVIDER,
  PaymentPoller,
  type PaymentProvider,
  PayoutBatch,
  Refunds,
  RefundSweeps,
} from '../src/payments/public/index.js';
import { Pricing } from '../src/pricing/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld, READER_PASS } from './fixtures/cart-world.js';
import { expectLedger, forgetLedger } from './fixtures/ledger-world.js';
import { proveSecondFactor } from './fixtures/second-factor.js';

// Every order here signs in its own reader and shop: a fast machine passes 120 requests a minute, and the global throttler would answer 429.
const throttleLimit = process.env.THROTTLE_LIMIT;
process.env.THROTTLE_LIMIT = '1000000';
const { AppModule } = await import('../src/app.module.js');
if (throttleLimit === undefined) delete process.env.THROTTLE_LIMIT;
else process.env.THROTTLE_LIMIT = throttleLimit;

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'refunds-e2e-';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const TEXT = 'Il manque un livre dans le colis remis.';
/** 10 % + 3 % on the reader (N1), shared (N2). */
const N1 = { commissionRateBps: 1000, providerFeeBps: 300, buyerShareBps: 10_000 };
const N2 = { commissionRateBps: 1000, providerFeeBps: 300, buyerShareBps: 5000 };
const THREE = [4_000, 4_000, 5_000];

type Body = Record<string, unknown>;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const gate = () => {
  let open = () => {};
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { open, promise };
};

describe('the refunds that start by themselves (story 08-07), through the simulated provider', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sweeps: RefundSweeps;
  let refunds: Refunds;
  let poller: PaymentPoller;
  let release: EscrowRelease;
  let job: DisbursementJob;
  let ledger: Ledger;
  let provider: PaymentProvider;
  let audit: AuditService;
  const captured = vi.fn<(error: unknown, context: { errorCode?: string; refundId?: string; orderId?: string }) => void>();
  let rates = N1;
  let numbers = 0;
  /**
   * A number of this file's own, ending in 0: the simulated provider pays it. Each from the counter alone,
   * so an order's paying number is never a shop's payout number (the clock read at each made two equal).
   */
  const numbersFrom = Date.now();
  const newNumber = () => `67${String((numbersFrom + ++numbers) % 1_000_000).padStart(6, '0')}0`;
  let offset = 0;
  /** MMGate's bodies for the next `disburse` calls, one each; then the simulated provider's. */
  let script: Body[] = [];
  let sent: ReturnType<typeof vi.fn<PaymentProvider['disburse']>>;
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  const deleted: string[] = [];
  /** The orders of the running test: their ledger is checked when it ends (criterion 12). */
  const scenario: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ErrorReporter)
      .useValue({ capture: captured })
      .overrideProvider(Pricing)
      .useValue({ current: async () => rates })
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    sweeps = app.get(RefundSweeps);
    refunds = app.get(Refunds);
    poller = app.get(PaymentPoller);
    release = app.get(EscrowRelease);
    job = app.get(DisbursementJob);
    ledger = app.get(Ledger);
    audit = app.get(AuditService);
    provider = app.get<PaymentProvider>(PAYMENT_PROVIDER);
    // The day's limit and the gate count every disbursement of this database: what other files left goes.
    const left = { refund: { is: null } };
    await prisma.providerOperation.deleteMany({ where: { kind: 'DISBURSE', disbursement: left } });
    while ((await prisma.disbursement.deleteMany({ where: { ...left, retry: { is: null } } })).count > 0);
    await prisma.moneyOutGate.updateMany({ data: { stoppedAt: null, stopCode: null, stopId: null, stopDisbursementId: null, alertedAt: null } });
  });

  beforeEach(async () => {
    await prisma.moneyOutGate.updateMany({ data: { stoppedAt: null, stopCode: null, alertedAt: null } });
    script = [];
    const simulated = provider.disburse.bind(provider);
    sent = vi.spyOn(provider, 'disburse').mockImplementation(async (asked) => {
      // The simulated provider refuses the same number and amount within 10 real minutes; tests do not wait.
      (provider as unknown as { paidOut: Map<string, number> }).paidOut.clear();
      const next = script.shift();
      if (next === undefined) return simulated(asked);
      const answer = { MONT: asked.amountXaf, ...next, ...(next.IDOPER ? { IDOPER: `${next.IDOPER as string}${asked.partnerRef}` } : {}) };
      return new MmgateProvider('fake-partner-token', 'https://mmgate.example', async () => ({ text: async () => JSON.stringify(answer) })).disburse(asked);
    }) as never;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    captured.mockReset();
    rates = N1;
    (refunds as unknown as { config: { toOrange: boolean } }).config.toOrange = false;
    await app.get(OrderPayments).settled();
    const ids = scenario.splice(0);
    if (ids.length > 0) await expectLedger(prisma, ids);
  });

  afterAll(async () => {
    const ids = (await prisma.order.findMany({ where: { store: { slug: { startsWith: PREFIX } } }, select: { id: true } })).map((o) => o.id);
    await forgetLedger(prisma, ids);
    const disputes = (await prisma.dispute.findMany({ where: { orderId: { in: ids } }, select: { id: true } })).map((d) => d.id);
    await prisma.notification.deleteMany({ where: { refType: 'Dispute', refId: { in: disputes } } });
    await prisma.dispute.deleteMany({ where: { orderId: { in: ids } } });
    await prisma.providerOperation.deleteMany({ where: { intent: { orderId: { in: ids } } } });
    await prisma.paymentIntent.deleteMany({ where: { orderId: { in: ids } } });
    await prisma.auditEntry.deleteMany({ where: { subjectType: 'Order', subjectId: { in: ids } } });
    await world.cleanUp(deleted);
    await app.close();
  });

  async function shop(label: string) {
    const owner = await world.reader(`owner-${label}`);
    await prisma.user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() } });
    const store = await world.shop(`Boutique ${label}`);
    await prisma.store.update({ where: { id: store.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id } });
    return { id: store.id, owner };
  }

  /** One order of its own reader, at its own shop or at `sameShop`, awaiting payment: one copy per price, plus 1 000 F of delivery. */
  async function order(label: string, { prices = [13_000], delivery = 1_000, sameShop }: { prices?: number[]; delivery?: number; sameShop?: { id: string; owner: Awaited<ReturnType<typeof shop>>['owner'] } } = {}) {
    const at = sameShop ?? (await shop(label));
    const reader = await world.reader(label);
    for (const [i, price] of prices.entries()) {
      const copy = await world.copy(at.id, 1, price, `Livre ${i + 1}`);
      await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    }
    const { body } = await world.orderPickup(reader.cookie).expect(201);
    const row = await prisma.order.findUniqueOrThrow({ where: { ref: body.ref }, select: { id: true, booksXaf: true, buyerFeeXaf: true, items: { orderBy: [{ title: 'asc' }], select: { id: true } } } });
    const totalXaf = row.booksXaf + delivery + row.buyerFeeXaf;
    await prisma.order.update({ where: { id: row.id }, data: { deliveryFeeXaf: delivery, totalXaf } });
    // A number of its own: no limit is shared.
    const msisdn = newNumber();
    return { id: row.id, ref: body.ref as string, totalXaf, storeId: at.id, owner: at.owner, reader, msisdn, itemIds: row.items.map((item) => item.id) };
  }
  type Order = Awaited<ReturnType<typeof order>>;

  const pay = (o: Order) => http().post(`/v1/orders/${o.ref}/payments`).set('Cookie', o.reader.cookie).send({ operator: 'MTN', msisdn: o.msisdn });
  const readPayments = async () => {
    await poller.poll(() => new Date(Date.now() + 6_000));
    await poller.poll(() => new Date(Date.now() + 12_000));
  };

  /** A paid order, its money held. */
  async function paid(label: string, wanted: Parameters<typeof order>[1] = {}, at = N1): Promise<Order> {
    rates = at;
    const o = await order(label, wanted);
    await pay(o).expect(202);
    scenario.push(o.id);
    await readPayments();
    expect(await statusOf(o)).toBe('PAID');
    return o;
  }

  /** Paid once the order could no longer be: `before` ends it between « Payer » and the job's reads. */
  async function paidLate(label: string, before: (o: Order) => Promise<unknown>): Promise<Order> {
    const o = await order(label);
    await pay(o).expect(202);
    scenario.push(o.id);
    await before(o);
    await readPayments();
    return o;
  }

  /** A second collection of a paid order, as if its reader had paid twice. */
  async function paidAgain(o: Order) {
    const first = await prisma.providerOperation.findFirstOrThrow({ where: { intent: { orderId: o.id } }, select: { intentId: true } });
    await prisma.providerOperation.create({ data: { intentId: first.intentId, kind: 'COLLECT', state: 'ACCEPTED', idoper: `SIM-pays-${randomUUID()}`, nextPollAt: new Date(), createdAt: new Date() } });
    await readPayments();
  }

  const dbNow = () => prisma.$transaction((tx) => databaseNow(tx));
  const statusOf = async (o: Order) => (await prisma.order.findUniqueOrThrow({ where: { id: o.id }, select: { status: true } })).status;
  async function handOver(o: Order, ago: number) {
    const handedOverAt = new Date((await dbNow()).getTime() - ago);
    await prisma.order.update({ where: { id: o.id }, data: { status: 'HANDED_OVER', acceptedAt: new Date(handedOverAt.getTime() - HOUR), readyAt: new Date(handedOverAt.getTime() - 60_000), handedOverAt } });
  }

  async function disputed(o: Order) {
    if ((await statusOf(o)) !== 'HANDED_OVER') await handOver(o, 2 * HOUR);
    const res = await http().post(`/v1/orders/${o.ref}/dispute`).set('Cookie', o.reader.cookie).send({ reason: 'MISSING_BOOK', text: TEXT, itemIds: o.itemIds }).expect(201);
    return res.body.dispute.id as string;
  }
  const shopRefunds = (o: Order, itemIds = o.itemIds) => http().post(`/v1/seller/orders/${o.ref}/dispute/refund`).set('Cookie', o.owner.cookie).send({ itemIds }).expect(200);
  /** The shop agrees to give back these lines of a disputed order. */
  async function agreed(o: Order, itemIds = o.itemIds) {
    const id = await disputed(o);
    await shopRefunds(o, itemIds);
    return id;
  }
  async function admin(label: string) {
    const account = await world.reader(`admin-${label}`);
    await prisma.user.update({ where: { id: account.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
    return account;
  }
  /** The owner decides `REFUND_ALL` on a disputed order. */
  async function decided(o: Order) {
    const disputeId = await disputed(o);
    await prisma.dispute.update({ where: { id: disputeId }, data: { status: 'ESCALATED', escalatedBy: 'SYSTEM', escalatedAt: new Date() } });
    await app.get(OwnerDisputes).decide((await admin(`d${numbers}`)).id, disputeId, { outcome: 'REFUND_ALL', decidedAgainst: 'NONE', reason: 'Décidé après lecture des deux parties.' });
    return disputeId;
  }

  /** A settled refund outcome written as it stands, for an order no route would dispute any more. */
  const refundOutcome = (o: Order) =>
    prisma.dispute.create({ data: { orderId: o.id, reason: 'NOT_HANDED_OVER', itemIds: o.itemIds, status: 'RESOLVED', outcome: 'REFUND_ALL', outcomeBy: 'SHOP', refundItemIds: o.itemIds, resolvedAt: new Date() } });

  /** Runs the disbursement job until nothing of it waits on the job, its clock moving 6 s a run. */
  async function send(runs = 14) {
    for (let run = 0; run < runs; run++) {
      offset += 6_000;
      await job.tick((time) => new Date(time.getTime() + offset));
    }
  }

  const refundsOf = (o: Order) => prisma.refund.findMany({ where: { orderId: o.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: { items: true } });
  const onlyRefund = async (o: Order) => {
    const rows = await refundsOf(o);
    expect(rows).toHaveLength(1);
    return rows[0]!;
  };
  const disbursementsOf = async (o: Order) => prisma.disbursement.findMany({ where: { originId: { in: (await refundsOf(o)).map((r) => r.id) } } });
  const balance = (o: Order, account: 'ESCROW_HELD' | 'SUSPENSE' | 'REFUNDS_PENDING') => balanceOf(prisma, account, { orderId: o.id });
  const escrowOf = (o: Order) => prisma.orderEscrow.findUnique({ where: { orderId: o.id } });
  const available = (o: Order) => balanceOf(prisma, 'SHOP_AVAILABLE', { storeId: o.storeId });
  const revenue = async (o: Order) => {
    const lines = await prisma.ledgerEntry.findMany({ where: { orderId: o.id, account: 'PLATFORM_REVENUE' } });
    // `|| 0`: no line must read 0, never -0.
    return -lines.reduce((sum, line) => sum + Number(line.amountXaf), 0) || 0;
  };
  const journal = (o: Order, action: string) => prisma.auditEntry.findMany({ where: { subjectType: 'Order', subjectId: o.id, action } });
  const reports = (errorCode: string) => captured.mock.calls.filter(([, context]) => context.errorCode === errorCode);

  it.each([
    ['N1 (R1)', N1, 15_690, 4_520, 11_170, 10_000],
    ['N2 (R2)', N2, 14_845, 4_260, 10_585, 9_415],
  ])('criteria 1 and 4: %s, the shop agrees to refund the 4 000 F book: sent to the paying number, then the rest released', async (_, rates_, total, back, left, shopXaf) => {
    const o = await paid('ac1', { prices: THREE }, rates_);
    expect(o.totalXaf).toBe(total);
    await agreed(o, [o.itemIds[0]!]);
    expect(await sweeps.sweep()).toBe(1);

    const refund = await onlyRefund(o);
    expect(refund).toMatchObject({ amountXaf: back, booksXaf: 4_000, whole: false, cause: 'DISPUTE_AGREED', status: 'QUEUED', reason: null, paidXaf: 0 });
    expect(refund.items).toEqual([{ refundId: refund.id, orderItemId: o.itemIds[0], quantity: 1, amountXaf: 4_000 }]);
    expect(await disbursementsOf(o)).toMatchObject([{ id: refund.disbursementId, kind: 'REFUND', amountXaf: back, msisdn: o.msisdn }]);
    expect([await balance(o, 'ESCROW_HELD'), await balance(o, 'REFUNDS_PENDING')]).toEqual([left, back]);
    expect(await escrowOf(o)).toMatchObject({ refundedBooksXaf: 4_000, closedAt: null, closedAs: null });
    expect((await journal(o, 'REFUND_CREATED'))[0]).toMatchObject({ after: { orderRef: o.ref, refundId: refund.id, cause: 'DISPUTE_AGREED', amountXaf: back } });

    await send();
    expect(await onlyRefund(o)).toMatchObject({ status: 'PAID', paidXaf: back, settledAt: expect.any(Date) });
    expect(await balance(o, 'REFUNDS_PENDING')).toBe(0);
    expect(sent.mock.calls.map(([asked]) => [asked.msisdn, asked.amountXaf])).toEqual([[o.msisdn, back]]);
    expect(await journal(o, 'REFUND_SENT')).toHaveLength(1);
    expect(await prisma.notification.findMany({ where: { refType: 'Refund', refId: refund.id } })).toMatchObject([{ kind: 'REFUND_SENT', userId: o.reader.id }]);

    await handOver(o, 30 * HOUR);
    await release.releaseDue();
    expect([await available(o), await revenue(o), await balance(o, 'ESCROW_HELD')]).toEqual([shopXaf, 1_170, 0]);
    expect(await escrowOf(o)).toMatchObject({ closedAs: 'RELEASED' });
  });

  it.each([
    ['N1 (R3)', N1, 15_690],
    ['N2 (R4)', N2, 14_845],
  ])('criterion 2: %s, the owner decides REFUND_ALL: everything leaves, the order closed REFUNDED, never released', async (_, rates_, total) => {
    const o = await paid('ac2-all', { prices: THREE }, rates_);
    await decided(o);
    await sweeps.sweep();
    expect(await onlyRefund(o)).toMatchObject({ amountXaf: total, whole: true, cause: 'DISPUTE_DECIDED' });
    expect(await escrowOf(o)).toMatchObject({ closedAs: 'REFUNDED', closedAt: expect.any(Date), refundedBooksXaf: 13_000 });
    expect(await balance(o, 'ESCROW_HELD')).toBe(0);
    await handOver(o, 30 * HOUR);
    await release.releaseDue();
    expect([await available(o), await revenue(o)]).toEqual([0, 0]);
    await send();
    expect(await onlyRefund(o)).toMatchObject({ status: 'PAID', paidXaf: total });
  });

  /** R5 is reachable only by writing the dispute's row: the routes turn « every line » into REFUND_ALL. */
  async function everyLineWithoutTheWhole(o: Order) {
    const disputeId = await agreed(o, [o.itemIds[0]!]);
    await prisma.dispute.update({ where: { id: disputeId }, data: { refundItemIds: o.itemIds } });
  }

  it('criterion 2: R5, every book and not the delivery: 14 690 F leaves and the shop later gets 1 000 F; without delivery, closed at once', async () => {
    const o = await paid('ac2-r5', { prices: THREE });
    await everyLineWithoutTheWhole(o);
    const bare = await paid('ac2-r5-bare', { prices: THREE, delivery: 0 });
    await everyLineWithoutTheWhole(bare);
    await sweeps.sweep();

    expect(await onlyRefund(o)).toMatchObject({ amountXaf: 14_690, booksXaf: 13_000, whole: false });
    expect(await escrowOf(o)).toMatchObject({ closedAt: null });
    expect(await onlyRefund(bare)).toMatchObject({ amountXaf: 14_690, whole: true });
    expect(await escrowOf(bare)).toMatchObject({ closedAs: 'REFUNDED' });

    await handOver(o, 30 * HOUR);
    await handOver(bare, 30 * HOUR);
    await release.releaseDue();
    expect([await available(o), await revenue(o)]).toEqual([1_000, 0]);
    expect([await available(bare), await balance(bare, 'ESCROW_HELD')]).toEqual([0, 0]);
    await send();
  });

  it('criterion 2: paid twice then refunded whole by a dispute: two refunds of 15 690 F, one from each account, not a franc more', async () => {
    // The dispute's payment is not its intent's last try any more: its number is not sure, it waits.
    const o = await paid('ac2-twice');
    await paidAgain(o);
    await decided(o);
    expect(await sweeps.sweep()).toBe(2);
    const rows = await refundsOf(o);
    expect(rows.map((r) => `${r.cause} ${r.amountXaf}`).sort((a, b) => a.localeCompare(b))).toEqual([
      'DISPUTE_DECIDED 15690',
      'DOUBLE_PAYMENT 15690',
    ]);
    expect([await balance(o, 'ESCROW_HELD'), await balance(o, 'SUSPENSE'), await balance(o, 'REFUNDS_PENDING')]).toEqual([0, 0, 31_380]);
    await send(30);
    expect((await refundsOf(o)).map((r) => `${r.cause} ${r.status} ${r.reason}`).sort((a, b) => a.localeCompare(b))).toEqual([
      'DISPUTE_DECIDED WAITING_OWNER NUMBER_UNKNOWN',
      'DOUBLE_PAYMENT PAID null',
    ]);
    expect(sent.mock.calls.reduce((sum, [asked]) => sum + asked.amountXaf, 0)).toBe(15_690);
    expect(await balance(o, 'REFUNDS_PENDING')).toBe(15_690);
    expect(await sweeps.sweep()).toBe(0);
  });

  it('criteria 3 and 11: every outcome of a collection that paid nothing leaves whole with its cause; nothing held moves', async () => {
    const cases: Array<[outcome: string, cause: string, end: (o: Order) => Promise<unknown>]> = [
      ['EXPIRED', 'LATE_PAYMENT', (o) => prisma.stockReservation.updateMany({ where: { holderRef: o.id }, data: { createdAt: new Date(Date.now() - 3_600_000), expiresAt: new Date(Date.now() - 60_000) } })],
      ['RELEASED', 'LATE_PAYMENT', (o) => prisma.stockReservation.updateMany({ where: { holderRef: o.id }, data: { status: 'RELEASED', endedAt: new Date() } })],
      ['PAYMENT_EXPIRED', 'LATE_PAYMENT', (o) => prisma.order.update({ where: { id: o.id }, data: { status: 'PAYMENT_EXPIRED' } })],
      ['CANCELLED', 'LATE_PAYMENT', (o) => prisma.order.update({ where: { id: o.id }, data: { status: 'CANCELLED' } })],
      // Criterion 11: its shop suspended after the order, the reader is refunded all the same.
      ['SHOP_SUSPENDED', 'SHOP_SUSPENDED_PAID', (o) => prisma.store.update({ where: { id: o.storeId }, data: { status: 'SUSPENDED', suspendedAt: new Date() } })],
    ];
    const orders: Order[] = [];
    for (const [outcome, , end] of cases) orders.push(await paidLate(`ac3-${outcome.toLowerCase()}`, end));
    expect(await sweeps.sweep()).toBe(cases.length);
    for (const [i, [outcome, cause]] of cases.entries()) {
      const o = orders[i]!;
      const operation = await prisma.providerOperation.findFirstOrThrow({ where: { intent: { orderId: o.id } } });
      expect(operation.orderOutcome, outcome).toBe(outcome);
      expect(await onlyRefund(o), outcome).toMatchObject({ cause, originId: operation.id, operationId: operation.id, amountXaf: 15_690, booksXaf: 0, whole: true, items: [] });
      expect([await balance(o, 'SUSPENSE'), await balance(o, 'REFUNDS_PENDING'), await balance(o, 'ESCROW_HELD')], outcome).toEqual([0, 15_690, 0]);
      expect(await escrowOf(o), outcome).toBeNull();
    }
    await send(40);
    for (const o of orders) expect(await onlyRefund(o)).toMatchObject({ status: 'PAID' });
  }, 60_000);

  it('criterion 3: a collection whose money 08-04 has not set aside gets nothing; booked, the next run refunds it', async () => {
    const o = await paid('ac3-unbooked');
    const first = await prisma.providerOperation.findFirstOrThrow({ where: { intent: { orderId: o.id } } });
    const unbooked = await prisma.providerOperation.create({ data: { intentId: first.intentId, kind: 'COLLECT', state: 'SUCCEEDED', orderOutcome: 'ALREADY_PAID', idoper: `SIM-pays-${randomUUID()}`, createdAt: new Date(), settledAt: new Date() } });
    expect(await sweeps.sweep()).toBe(0);
    expect(await refundsOf(o)).toEqual([]);
    await prisma.$transaction((tx) => ledger.post(tx, { origin: { kind: 'COLLECTION', id: unbooked.id }, lines: [debit('PROVIDER_CASH', 15_690), credit('SUSPENSE', 15_690, { orderId: o.id })] }));
    expect(await sweeps.sweep()).toBe(1);
    expect(await onlyRefund(o)).toMatchObject({ cause: 'DOUBLE_PAYMENT', amountXaf: 15_690 });
    await send();
  });

  it('criterion 5: a 403: FAILED, the money still owed, one alert, one more 24 h later, none in between', async () => {
    const o = await paid('ac5', { prices: THREE });
    await agreed(o, [o.itemIds[0]!]);
    await sweeps.sweep();
    script.push({ ETAT: 300, IDOPER: 'SIM-refused-' });
    await send();
    const refund = await onlyRefund(o);
    expect(refund).toMatchObject({ status: 'FAILED', reason: 'REFUSED', paidXaf: 0, settledAt: null });
    expect([await balance(o, 'REFUNDS_PENDING'), await balance(o, 'ESCROW_HELD')]).toEqual([4_520, 11_170]);
    expect(await journal(o, 'REFUND_FAILED')).toHaveLength(1);
    expect(await prisma.notification.count({ where: { refType: 'Refund', refId: refund.id } })).toBe(0);

    const start = Date.now();
    for (const later of [0, HOUR, 23 * HOUR]) await sweeps.sweep(new Date(start + later));
    expect(reports('REFUND_WAITING').filter(([, c]) => c.refundId === refund.id)).toHaveLength(1);
    await sweeps.sweep(new Date(start + 25 * HOUR));
    expect(reports('REFUND_WAITING').filter(([, c]) => c.refundId === refund.id)).toHaveLength(2);
  });

  it('criterion 5: R9, three pieces and the last refused: 9 999 F booked as sent, 5 691 F still owed', async () => {
    const o = await paid('ac5-r9');
    await decided(o);
    await sweeps.sweep();
    script.push({ ETAT: 311, capaciteMaxUneOperation: 5_000 }, { ETAT: 300, IDOPER: 'SIM-pays-' }, { ETAT: 300, IDOPER: 'SIM-pays-' }, { ETAT: 300, IDOPER: 'SIM-refused-' });
    await send(30);
    expect(sent.mock.calls.map(([asked]) => asked.amountXaf).slice(0, 3)).toEqual([15_690, 5_000, 4_999]);
    expect(await onlyRefund(o)).toMatchObject({ status: 'FAILED', reason: 'REFUSED', paidXaf: 9_999 });
    expect(await balance(o, 'REFUNDS_PENDING')).toBe(5_691);
  });

  it('criterion 6: two jobs at once, then again: one refund, one disbursement, one entry', async () => {
    const o = await paid('ac6');
    const disputeId = await decided(o);
    const [first, second] = await Promise.all([refunds.fromDispute(o.id), refunds.fromDispute(o.id)]);
    expect([first, second].filter(Boolean)).toEqual([true]);
    await Promise.all([sweeps.run(), sweeps.run()]);
    await sweeps.sweep();
    expect(await onlyRefund(o)).toMatchObject({ originId: disputeId });
    expect(await disbursementsOf(o)).toHaveLength(1);
    expect(await prisma.ledgerTransaction.count({ where: { originKind: 'REFUND_OWED', entries: { some: { orderId: o.id } } } })).toBe(1);
    await send();
  }, 30_000);

  it('criterion 7: more than what is held: the service writes nothing and reports it; the database refuses it too', async () => {
    const o = await paid('ac7');
    await decided(o);
    const of = { orderId: o.id, storeId: o.storeId };
    // 1 F of the held money taken by an entry the order's amounts do not know.
    const tampered = randomUUID();
    await prisma.$transaction((tx) => ledger.post(tx, { origin: { kind: 'REFUND_OWED', id: tampered }, lines: [debit('ESCROW_HELD', 1, of), credit('REFUNDS_PENDING', 1, of)] }));
    expect(await sweeps.sweep()).toBe(0);
    expect(await refundsOf(o)).toEqual([]);
    expect(await escrowOf(o)).toMatchObject({ closedAt: null, refundBookedAt: null });
    expect(reports('REFUND_FAILED_TO_START').map(([, c]) => c.orderId)).toContain(o.id);
    await expect(
      prisma.$transaction((tx) => ledger.post(tx, { origin: { kind: 'REFUND_OWED', id: randomUUID() }, lines: [debit('ESCROW_HELD', 15_690, of), credit('REFUNDS_PENDING', 15_690, of)] })),
    ).rejects.toThrow();
    // The tampered entry is this test's own: the order is no longer the fixture's to check.
    scenario.splice(scenario.indexOf(o.id), 1);
  });

  it('criterion 8: Orange, a number that may not be the payer’s, or above 500 000 F: booked, waiting, nothing sent; the rest released; the owner told', async () => {
    const orange = await paid('ac8-orange', { prices: THREE });
    await prisma.paymentIntent.updateMany({ where: { orderId: orange.id }, data: { msisdn: '699000010', operator: 'ORANGE' } });
    const changed = await paid('ac8-unknown', { prices: THREE });
    const first = await prisma.providerOperation.findFirstOrThrow({ where: { intent: { orderId: changed.id } } });
    await prisma.providerOperation.create({ data: { intentId: first.intentId, kind: 'COLLECT', state: 'CANCELLED', settledAt: new Date(), createdAt: new Date(Date.now() + 60_000) } });
    const big = await paid('ac8-big', { prices: [500_000] });
    await agreed(orange, [orange.itemIds[0]!]);
    await agreed(changed, [changed.itemIds[0]!]);
    await decided(big);
    await sweeps.sweep();

    expect(await onlyRefund(orange)).toMatchObject({ status: 'WAITING_OWNER', reason: 'ORANGE_NUMBER', disbursementId: null });
    expect(await onlyRefund(changed)).toMatchObject({ status: 'WAITING_OWNER', reason: 'NUMBER_UNKNOWN', disbursementId: null });
    expect(await onlyRefund(big)).toMatchObject({ status: 'WAITING_OWNER', reason: 'ABOVE_MAX', disbursementId: null });
    expect(reports('REFUND_WAITING')).toHaveLength(3);
    await send(2);
    expect(sent).not.toHaveBeenCalled();

    await handOver(orange, 30 * HOUR);
    await release.releaseDue();
    expect(await available(orange)).toBe(10_000);

    (refunds as unknown as { config: { toOrange: boolean } }).config.toOrange = true;
    await sweeps.sweep();
    await sweeps.sweep();
    expect(await onlyRefund(orange)).toMatchObject({ status: 'QUEUED', reason: null });
    expect(await disbursementsOf(orange)).toMatchObject([{ operator: 'ORANGE', msisdn: '699000010', amountXaf: 4_520 }]);
    expect(await onlyRefund(changed)).toMatchObject({ status: 'WAITING_OWNER' });
    expect(await onlyRefund(big)).toMatchObject({ status: 'WAITING_OWNER' });
    await send();
    expect(await onlyRefund(orange)).toMatchObject({ status: 'PAID' });
  });

  /** A batch of payouts of 900 000 F, queued: 100 000 F left of the day's 1 000 000. */
  async function payoutBatch() {
    const ids: string[] = [];
    for (let i = 0; i < 2; i++) {
      // Not due for a month: this file's job leaves them queued.
      const row = await prisma.disbursement.create({ data: { kind: 'SHOP', originId: randomUUID(), operator: 'MTN', msisdn: '671731400', amountXaf: 450_000, nextStepAt: new Date(Date.now() + 30 * DAY), triesFrom: new Date() } });
      ids.push(row.id);
    }
    return {
      /** Each one asked of the provider and paid. */
      async asked() {
        for (const id of ids) {
          await prisma.providerOperation.create({ data: { disbursementId: id, kind: 'DISBURSE', state: 'SUCCEEDED', amountXaf: 450_000, idoper: `SIM-batch-${randomUUID()}`, settledAt: new Date() } });
          await prisma.disbursement.update({ where: { id }, data: { status: 'SUCCEEDED', settledAt: new Date() } });
        }
      },
      async gone() {
        await prisma.providerOperation.deleteMany({ where: { disbursementId: { in: ids } } });
        await prisma.disbursement.deleteMany({ where: { id: { in: ids } } });
      },
    };
  }

  it('the day’s limit (08-14): a refund above what is left waits and the gate stays open; it leaves once there is room', async () => {
    const o = await paid('day-limit', { prices: [150_000] });
    await decided(o);
    const sentBatch = await payoutBatch();
    await sentBatch.asked();
    await sweeps.sweep();
    await send(3);
    expect(await app.get(Disbursements).gate()).toMatchObject({ stopped: false });
    expect(sent).not.toHaveBeenCalled();
    expect(await onlyRefund(o)).toMatchObject({ status: 'WAITING_OWNER', reason: 'DAILY_LIMIT', disbursementId: null });
    expect(await balance(o, 'REFUNDS_PENDING')).toBe((await onlyRefund(o)).amountXaf);
    await sweeps.sweep();
    expect(reports('REFUND_WAITING')).toHaveLength(1);
    await sentBatch.gone();

    // Queued and not asked yet counts too: it leaves before the refund, and would fill the day.
    const queuedBatch = await payoutBatch();
    await sweeps.sweep();
    expect(await onlyRefund(o)).toMatchObject({ status: 'WAITING_OWNER', reason: 'DAILY_LIMIT' });
    await queuedBatch.gone();

    await sweeps.sweep();
    await sweeps.sweep();
    expect(await onlyRefund(o)).toMatchObject({ status: 'QUEUED', reason: null });
    await send();
    expect(await onlyRefund(o)).toMatchObject({ status: 'PAID' });
    expect(await disbursementsOf(o)).toHaveLength(1);
  });

  /** What is left of the day's limit, as a refund reads it. */
  const room = async () => {
    const disbursements = app.get(Disbursements);
    return disbursements.roomXaf(prisma, await dbNow(), disbursements.dailyMaxXaf);
  };

  /** Payouts asked today until `left` remains of the day's limit; `gone`: as once a day has passed. */
  async function dayLeaving(left: number) {
    const ids: string[] = [];
    for (let rest = (await room()) - left; rest > 0; rest -= 500_000) {
      const amountXaf = Math.min(rest, 500_000);
      const row = await prisma.disbursement.create({ data: { kind: 'SHOP', originId: randomUUID(), operator: 'MTN', msisdn: '671731400', amountXaf, status: 'SUCCEEDED', settledAt: new Date(), nextStepAt: new Date(), triesFrom: new Date() } });
      await prisma.providerOperation.create({ data: { disbursementId: row.id, kind: 'DISBURSE', state: 'SUCCEEDED', amountXaf, idoper: `SIM-day-${randomUUID()}`, settledAt: new Date() } });
      ids.push(row.id);
    }
    expect(await room()).toBe(left);
    return {
      async gone() {
        await prisma.providerOperation.deleteMany({ where: { disbursementId: { in: ids } } });
        await prisma.disbursement.deleteMany({ where: { id: { in: ids } } });
      },
    };
  }
  const waitsForRoom = { status: 'WAITING_OWNER', reason: 'DAILY_LIMIT', disbursementId: null };

  it('the day’s limit: the refund that has waited longest goes first; no newer one passes it, day after day', async () => {
    const big = await paid('fair-big', { prices: [150_000] });
    const small = await paid('fair-small');
    const later = await paid('fair-later');
    await decided(big);

    const first = await dayLeaving(100_000);
    await sweeps.sweep();
    expect(await onlyRefund(big)).toMatchObject(waitsForRoom);
    // It would fit what is left of the day: it still waits behind the older one.
    await decided(small);
    await sweeps.sweep();
    await sweeps.sweep();
    expect(await onlyRefund(small)).toMatchObject(waitsForRoom);
    await send(3);
    expect(sent).not.toHaveBeenCalled();
    await first.gone();

    const second = await dayLeaving(100_000);
    await decided(later);
    await sweeps.sweep();
    for (const o of [big, small, later]) expect(await onlyRefund(o)).toMatchObject(waitsForRoom);
    await second.gone();

    await sweeps.sweep();
    for (const o of [big, small, later]) expect(await onlyRefund(o)).toMatchObject({ status: 'QUEUED', reason: null });
    await send(20);
    for (const o of [big, small, later]) expect(await onlyRefund(o)).toMatchObject({ status: 'PAID' });
  });

  it('the day’s limit: a refund above the whole of it holds no other', async () => {
    const big = await paid('whole-big', { prices: [150_000] });
    const small = await paid('whole-small');
    await decided(big);
    const day = await dayLeaving(100_000);
    vi.spyOn(app.get(Disbursements), 'dailyMaxXaf', 'get').mockReturnValue(100_000);
    await sweeps.sweep();
    await decided(small);
    await sweeps.sweep();
    expect(await onlyRefund(big)).toMatchObject(waitsForRoom);
    expect(await onlyRefund(small)).toMatchObject({ status: 'QUEUED', reason: null });
    vi.restoreAllMocks();
    await day.gone();
    sent = vi.spyOn(provider, 'disburse') as never;
    (provider as unknown as { paidOut: Map<string, number> }).paidOut.clear();
    await sweeps.sweep();
    await send(20);
    for (const o of [big, small]) expect(await onlyRefund(o)).toMatchObject({ status: 'PAID' });
  });

  it('the day’s limit: a refund whose sending keeps throwing holds no newer one, and still goes first once it can be sent', async () => {
    const stuck = await paid('throw-stuck', { prices: [150_000] });
    const waiting = await paid('throw-waiting');
    const newer = await paid('throw-newer');
    await decided(stuck);
    const day = await dayLeaving(100_000);
    await sweeps.sweep();
    const { id } = await onlyRefund(stuck);
    await decided(waiting);
    await sweeps.sweep();
    for (const o of [stuck, waiting]) expect(await onlyRefund(o)).toMatchObject(waitsForRoom);
    await day.gone();

    const disbursements = app.get(Disbursements);
    const queue = disbursements.queue.bind(disbursements);
    const broken = vi.spyOn(disbursements, 'queue').mockImplementation(async (tx, asked) => {
      if (asked.originId === id) throw new Error('the sending of this one refund fails');
      return queue(tx, asked);
    });
    captured.mockClear();
    await sweeps.sweep();
    expect(await onlyRefund(stuck)).toMatchObject(waitsForRoom);
    expect(await onlyRefund(waiting)).toMatchObject({ status: 'QUEUED', reason: null });
    // Among others maybe: an order left broken by an earlier test of this file is reported too.
    const failed = reports('REFUND_FAILED_TO_START').map(([, c]) => c.orderId);
    expect(failed).toContain(stuck.id);
    expect(failed).not.toContain(waiting.id);
    // Its alert stays: told to the owner as every waiting one, once a day.
    await sweeps.sweep(new Date(Date.now() + DAY + HOUR));
    expect(reports('REFUND_WAITING').map(([, c]) => c.refundId)).toContain(id);
    // A new one, younger, is not held back either, while the older one goes on failing.
    await decided(newer);
    await sweeps.sweep();
    expect(await onlyRefund(newer)).toMatchObject({ status: 'QUEUED', reason: null });
    expect(await onlyRefund(stuck)).toMatchObject(waitsForRoom);
    expect(await room()).toBeGreaterThanOrEqual(0);

    broken.mockRestore();
    await sweeps.sweep();
    expect(await onlyRefund(stuck)).toMatchObject({ status: 'QUEUED', reason: null });
    await send(20);
    for (const o of [stuck, waiting, newer]) expect(await onlyRefund(o)).toMatchObject({ status: 'PAID' });
    // As once a day has passed: these sendings take nothing of the 24 h the next tests share.
    const originId = { in: (await Promise.all([stuck, waiting, newer].map(onlyRefund))).map((r) => r.id) };
    await prisma.providerOperation.updateMany({ where: { disbursement: { originId } }, data: { createdAt: new Date((await dbNow()).getTime() - 2 * DAY) } });
  });

  it('criterion 9: an order already released gets no refund and no entry', async () => {
    const o = await paid('ac9-released');
    await handOver(o, 30 * HOUR);
    await release.releaseDue();
    await refundOutcome(o);
    expect(await sweeps.sweep()).toBe(0);
    expect(await refunds.fromDispute(o.id)).toBe(false);
    expect(await refundsOf(o)).toEqual([]);
  });

  /** A transaction of someone else that holds its locks until told to go on. */
  function holding(first: (tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0]) => Promise<unknown>, then: (tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0]) => Promise<unknown>) {
    const inside = gate();
    const go = gate();
    const done = prisma.$transaction(
      async (tx) => {
        await first(tx);
        inside.open();
        await go.promise;
        await then(tx);
      },
      { timeout: 20_000 },
    );
    // A first step that fails says so, instead of a test waiting for its time limit.
    return { inside: Promise.race([inside.promise, done]), go: go.open, done };
  }
  /** Whether `work` ended within half a second: a lock it waits for is not given. */
  async function settlesNow(work: Promise<unknown>) {
    let settled = false;
    const end = () => (settled = true);
    void work.then(end, end);
    await wait(500);
    return settled;
  }

  it('criterion 9: the release while the refund is being written waits for it, then pays the rest; before it, pays nothing', async () => {
    const o = await paid('ac9-race', { prices: THREE });
    await agreed(o, [o.itemIds[0]!]);
    await handOver(o, 30 * HOUR);
    // Release first: the refund is owed and not booked, nothing leaves.
    await release.releaseDue();
    expect(await escrowOf(o)).toMatchObject({ closedAt: null });

    const inside = gate();
    const go = gate();
    const real = audit.record.bind(audit);
    const record = vi.spyOn(audit, 'record').mockImplementation(async (tx, line) => {
      if (line.action === 'REFUND_CREATED' && line.subjectId === o.id) {
        inside.open();
        await go.promise;
      }
      return real(tx, line);
    });
    const refund = refunds.fromDispute(o.id);
    await inside.promise;
    const releasing = release.releaseDue();
    expect(await settlesNow(releasing), 'the release waits for the order’s lock').toBe(false);
    go.open();
    expect(await refund).toBe(true);
    await releasing;
    record.mockRestore();
    await release.releaseDue();
    expect([await available(o), await revenue(o), await balance(o, 'ESCROW_HELD'), await balance(o, 'REFUNDS_PENDING')]).toEqual([10_000, 1_170, 0, 4_520]);
    await send();
  }, 30_000);

  it('criterion 10: a suspension in flight is waited for, then the reader is refunded', async () => {
    const o = await paid('ac10-suspension');
    await decided(o);
    const suspension = holding(
      (tx) => tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${o.storeId}::uuid FOR UPDATE`,
      (tx) => tx.store.update({ where: { id: o.storeId }, data: { status: 'SUSPENDED', suspendedAt: new Date() } }),
    );
    await suspension.inside;
    const refund = refunds.fromDispute(o.id);
    expect(await settlesNow(refund)).toBe(false);
    suspension.go();
    await suspension.done;
    expect(await refund).toBe(true);
    await send();
  }, 30_000);

  it('criterion 10: a shop’s write (« Accepter », the code: its row shared, then the order) and a refund cross without deadlock', async () => {
    const o = await paid('ac10-shop');
    await decided(o);
    const write = holding(
      (tx) => tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${o.storeId}::uuid FOR SHARE`,
      async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${o.id}::uuid FOR UPDATE`;
        await tx.order.update({ where: { id: o.id }, data: { readyAt: new Date() } });
      },
    );
    await write.inside;
    const refund = refunds.fromDispute(o.id);
    expect(await settlesNow(refund), 'shared with the shop’s own lock: the refund does not wait').toBe(true);
    write.go();
    await write.done;
    expect(await refund).toBe(true);
    await send();
  }, 30_000);

  it('criterion 10: a dispute being settled is not seen until it is committed; the account deleted meanwhile keeps its number', async () => {
    const o = await paid('ac10-dispute');
    const disputeId = await disputed(o);
    const settling = holding(
      (tx) => tx.dispute.update({ where: { id: disputeId }, data: { status: 'RESOLVED', outcome: 'REFUND_ALL', outcomeBy: 'SHOP', refundItemIds: o.itemIds, resolvedAt: new Date() } }),
      async () => {},
    );
    await settling.inside;
    expect(await sweeps.sweep()).toBe(0);
    settling.go();
    await settling.done;
    deleted.push(o.reader.id);
    const [started] = await Promise.all([sweeps.sweep(), http().delete('/v1/me').set('Cookie', o.reader.cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(204)]);
    expect(started).toBe(1);
    expect((await prisma.paymentIntent.findFirstOrThrow({ where: { orderId: o.id } })).msisdn).toBe(o.msisdn);
    await send();
    expect(await onlyRefund(o)).toMatchObject({ status: 'PAID' });
  }, 30_000);

  /** Holds the transaction that writes this journal line of this order until told to go on. */
  function heldAt(action: string, orderId: string) {
    const inside = gate();
    const go = gate();
    const real = audit.record.bind(audit);
    const spy = vi.spyOn(audit, 'record').mockImplementation(async (tx, line) => {
      if (line.action === action && line.subjectId === orderId) {
        inside.open();
        await go.promise;
      }
      return real(tx, line);
    });
    return { inside: inside.promise, go: go.open, restore: () => spy.mockRestore() };
  }

  it('criterion 10: a checkout at the same shop neither waits for a refund being written nor deadlocks with it', async () => {
    const o = await paid('ac10-checkout');
    await decided(o);
    const writing = heldAt('REFUND_CREATED', o.id);
    const refund = refunds.fromDispute(o.id);
    await writing.inside;
    const other = await world.reader('ac10-other');
    const copy = await world.copy(o.storeId, 1, 3_000, 'Autre');
    await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', other.cookie).send({ quantity: 1 }).expect(200);
    const checkout = world.orderPickup(other.cookie).then((res) => res.status);
    expect(await settlesNow(checkout)).toBe(true);
    expect(await checkout).toBe(201);
    writing.go();
    expect(await refund).toBe(true);
    writing.restore();
    await send();
  });

  it('criterion 10: the job and the release wait for the hook of one order, then each does its part', async () => {
    const o = await paid('ac10-hook', { prices: THREE });
    await agreed(o, [o.itemIds[0]!]);
    await sweeps.sweep();
    await handOver(o, 30 * HOUR);
    // A second payment, set aside: the job has not run on it yet.
    await paidAgain(o);
    const held = heldAt('REFUND_SENT', o.id);
    const sending = send(8);
    await held.inside;
    const job = sweeps.sweep();
    const releasing = release.releaseDue();
    expect(await settlesNow(job)).toBe(false);
    expect(await settlesNow(releasing)).toBe(false);
    held.go();
    await sending;
    await job;
    await releasing;
    held.restore();
    await release.releaseDue();
    await send();
    expect((await refundsOf(o)).map(({ cause, status, amountXaf, paidXaf }) => [cause, status, amountXaf - paidXaf])).toEqual([
      ['DISPUTE_AGREED', 'PAID', 0],
      ['DOUBLE_PAYMENT', 'PAID', 0],
    ]);
    expect([await balance(o, 'ESCROW_HELD'), await balance(o, 'SUSPENSE'), await balance(o, 'REFUNDS_PENDING')]).toEqual([0, 0, 0]);
    expect(await escrowOf(o)).toMatchObject({ closedAs: 'RELEASED' });
    // Criterion 7's tampered order is reported at every run: this one never is.
    expect(reports('REFUND_FAILED_TO_START').map(([, context]) => context.orderId)).not.toContain(o.id);
  });

  it('criterion 12: « settled » for another disbursement or another amount throws and writes nothing', async () => {
    const o = await paid('ac12');
    await decided(o);
    await sweeps.sweep();
    const refund = await onlyRefund(o);
    const hook = app.get(DisbursementHooks).get('REFUND')!;
    const outcome = { id: refund.disbursementId!, kind: 'REFUND' as const, originId: refund.id, amountXaf: 15_690, paidXaf: 15_690, unpaidXaf: 0, outcome: 'paid' as const };
    for (const wrong of [{ id: randomUUID() }, { amountXaf: 15_689, paidXaf: 15_689 }, { originId: randomUUID() }]) {
      await expect(prisma.$transaction((tx) => hook.settled(tx, { ...outcome, ...wrong }))).rejects.toThrow();
    }
    expect(await onlyRefund(o)).toMatchObject({ status: 'QUEUED', paidXaf: 0 });
    expect(await balance(o, 'REFUNDS_PENDING')).toBe(15_690);
    await send();
    // Final: told again, refused.
    await expect(prisma.$transaction((tx) => hook.settled(tx, outcome))).rejects.toThrow();
  });

  it('criterion 13: the ledger owes less than the refund knows: maySend says no, nothing leaves', async () => {
    const o = await paid('ac13');
    await decided(o);
    await sweeps.sweep();
    const of = { orderId: o.id, storeId: o.storeId };
    await prisma.$transaction((tx) => ledger.post(tx, { origin: { kind: 'REFUND_SETTLED', id: randomUUID() }, lines: [debit('REFUNDS_PENDING', 100, of), credit('PROVIDER_CASH', 100)] }));
    await send(3);
    expect(sent).not.toHaveBeenCalled();
    expect(await onlyRefund(o)).toMatchObject({ status: 'HELD', reason: 'ORIGIN_REFUSED' });
    expect(await disbursementsOf(o)).toMatchObject([{ status: 'HELD', reason: 'ORIGIN_REFUSED' }]);
    // The entry written by hand is this test's own.
    scenario.splice(scenario.indexOf(o.id), 1);
  });

  it('criterion 13: a crash before the commit leaves nothing; in the hook, the end is undone and told again: sent once', async () => {
    const o = await paid('ac13-crash');
    await decided(o);
    const post = vi.spyOn(ledger, 'post').mockRejectedValueOnce(new Error('the process died'));
    expect(await sweeps.sweep()).toBe(0);
    post.mockRestore();
    expect(await refundsOf(o)).toEqual([]);
    expect(await prisma.disbursement.count({ where: { kind: 'REFUND', msisdn: o.msisdn } })).toBe(0);
    expect(await escrowOf(o)).toMatchObject({ refundBookedAt: null, closedAt: null });
    expect(await sweeps.sweep()).toBe(1);

    const real = audit.record.bind(audit);
    const record = vi.spyOn(audit, 'record').mockImplementation(async (tx, line) => {
      if (line.action === 'REFUND_SENT') throw new Error('the journal is down');
      return real(tx, line);
    });
    await send(6);
    expect(await onlyRefund(o)).toMatchObject({ status: 'QUEUED', paidXaf: 0 });
    expect(await balance(o, 'REFUNDS_PENDING')).toBe(15_690);
    record.mockRestore();
    offset += 10 * 60_000;
    await send();
    expect(await onlyRefund(o)).toMatchObject({ status: 'PAID', paidXaf: 15_690 });
    expect(sent).toHaveBeenCalledTimes(1);
    expect(await journal(o, 'REFUND_SENT')).toHaveLength(1);
  });

  it('criterion 15: the reader and the shop read their refunds; anyone else 404, signed out 401; never a number', async () => {
    const o = await paid('ac15', { prices: THREE });
    await agreed(o, [o.itemIds[0]!]);
    const other = await paid('ac15-other');
    const owner = await admin('ac15');
    await proveSecondFactor(prisma, owner.id);
    await sweeps.sweep();
    const mine = () => http().get(`/v1/orders/${o.ref}/refunds`).set('Cookie', o.reader.cookie).expect(200);
    const before = await mine();
    expect(before.body).toEqual({ refunds: [{ amountXaf: 4_520, books: ['Livre 1'], whole: false, cause: 'DISPUTE_AGREED', state: 'IN_PROGRESS', at: expect.any(String) }] });
    await send();
    const after = await mine();
    expect(after.body.refunds[0]).toMatchObject({ state: 'REFUNDED' });
    const parcel = await http().get(`/v1/seller/orders/${o.ref}/refunds`).set('Cookie', o.owner.cookie).expect(200);
    expect(parcel.body).toEqual({ ...after.body, shopReceivesXaf: 10_000 });
    const desk = await http().get(`/v1/admin/orders/${o.ref}/refunds`).set('Cookie', owner.cookie).expect(200);
    expect(desk.body).toEqual(after.body);

    await http().get(`/v1/orders/${o.ref}/refunds`).set('Cookie', other.reader.cookie).expect(404);
    await http().get(`/v1/seller/orders/${o.ref}/refunds`).set('Cookie', other.owner.cookie).expect(404);
    await http().get(`/v1/seller/orders/${o.ref}/refunds`).set('Cookie', o.reader.cookie).expect(403);
    // The owner's routes are not told to exist to anyone else.
    await http().get(`/v1/admin/orders/${o.ref}/refunds`).set('Cookie', o.owner.cookie).expect(404);
    await request(app.getHttpServer()).get(`/v1/orders/${o.ref}/refunds`).expect(401);
    await request(app.getHttpServer()).get(`/v1/seller/orders/${o.ref}/refunds`).expect(401);
    // Criterion 18: no route starts one.
    for (const path of [`/v1/orders/${o.ref}/refunds`, `/v1/seller/orders/${o.ref}/refunds`, `/v1/admin/orders/${o.ref}/refunds`]) {
      await http().post(path).set('Cookie', owner.cookie).send({ amountXaf: 1, msisdn: o.msisdn }).expect(404);
    }

    const lines = await prisma.auditEntry.findMany({ where: { subjectType: 'Order', subjectId: o.id } });
    const logged = JSON.stringify([before.body, after.body, parcel.body, desk.body, lines.map((line) => line.after), captured.mock.calls]);
    expect(logged).not.toContain(o.msisdn);
    expect(logged).not.toContain('IDOPER');
  });

  it('criterion 16: a deleted account’s number stays until its refund is sent, then is masked 30 days after; without a refund, as before', async () => {
    const o = await paid('ac16', { prices: THREE });
    await handOver(o, 40 * DAY);
    await refundOutcome(o);
    const plain = await paid('ac16-plain');
    await handOver(plain, 40 * DAY);
    const numberOf = async (of: Order) => (await prisma.paymentIntent.findFirstOrThrow({ where: { orderId: of.id }, select: { msisdn: true } })).msisdn;
    for (const of of [o, plain]) {
      deleted.push(of.reader.id);
      await http().delete('/v1/me').set('Cookie', of.reader.cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(204);
    }
    // The outcome is not booked yet: kept. No refund at all: masked as before.
    expect(await numberOf(o)).toBe(o.msisdn);
    expect(await numberOf(plain)).toMatch(/^\*{7}/);
    await sweeps.sweep();
    await poller.poll(() => new Date(Date.now() + 31 * DAY));
    expect(await numberOf(o), 'owed').toBe(o.msisdn);
    await send();
    expect(await onlyRefund(o)).toMatchObject({ status: 'PAID' });
    await poller.poll(() => new Date(Date.now() + 29 * DAY));
    expect(await numberOf(o), 'sent 29 days ago').toBe(o.msisdn);
    await poller.poll(() => new Date(Date.now() + 31 * DAY));
    expect(await numberOf(o)).toMatch(/^\*{7}/);
  });

  // The two stories together: payouts (08-06) and refunds (08-07) share the ledger and the day's limit.
  describe('with the 10:00 payouts (story 08-06)', () => {
    const stores: string[] = [];
    const storeIds = () => ({ in: stores });

    afterAll(async () => {
      const payouts = await prisma.payout.findMany({ where: { storeId: storeIds() }, select: { id: true, disbursementId: true } });
      const disbursementIds = payouts.map((payout) => payout.disbursementId);
      await prisma.notification.deleteMany({ where: { refType: 'Payout', refId: { in: payouts.map((payout) => payout.id) } } });
      await prisma.payout.deleteMany({ where: { storeId: storeIds() } });
      await prisma.providerOperation.deleteMany({ where: { disbursementId: { in: disbursementIds } } });
      await prisma.disbursement.deleteMany({ where: { id: { in: disbursementIds } } });
      await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe('ALTER TABLE "LedgerEntry" DISABLE TRIGGER USER');
        await tx.$executeRawUnsafe('ALTER TABLE "LedgerTransaction" DISABLE TRIGGER USER');
        const ids = (await tx.ledgerTransaction.findMany({ where: { originId: { in: disbursementIds } }, select: { id: true } })).map((t) => t.id);
        await tx.ledgerEntry.deleteMany({ where: { transactionId: { in: ids } } });
        await tx.ledgerTransaction.deleteMany({ where: { id: { in: ids } } });
        await tx.$executeRawUnsafe('ALTER TABLE "LedgerEntry" ENABLE TRIGGER USER');
        await tx.$executeRawUnsafe('ALTER TABLE "LedgerTransaction" ENABLE TRIGGER USER');
      });
      await prisma.payoutNumber.deleteMany({ where: { storeId: storeIds() } });
      await prisma.auditEntry.deleteMany({ where: { subjectType: 'Store', subjectId: storeIds() } });
    });

    /** The shop of `o` gets a confirmed number: the batch may pay it. Answers the number. */
    async function payable(o: Order) {
      const msisdn = newNumber();
      const confirmedAt = new Date(Date.now() - HOUR);
      await prisma.payoutNumber.create({
        data: { storeId: o.storeId, operator: 'MTN', msisdn, status: 'ACTIVE', change: false, codeVerifiedAt: confirmedAt, holderCheckedAt: confirmedAt, confirmedByShopAt: confirmedAt, confirmedAt, activeFrom: confirmedAt },
      });
      stores.push(o.storeId);
      return msisdn;
    }
    /** One pass of the batch at that hour in Douala (UTC+1), `days` after the database's today. */
    const pass = async (days: number, time = '10:00') => {
      const today = new Date((await dbNow()).getTime() + HOUR).toISOString().slice(0, 10);
      await app.get(PayoutBatch).pass(() => new Date(Date.parse(`${today}T${time}:00+01:00`) + days * DAY));
    };
    const releaseNow = async (o: Order) => {
      await handOver(o, 30 * HOUR);
      await release.releaseDue();
    };
    const payoutsOf = async (o: Order) => (await prisma.payout.findMany({ where: { storeId: o.storeId }, orderBy: { day: 'asc' } })).map((p) => [p.amountXaf, p.status]);
    const sentTo = (msisdn: string) => sent.mock.calls.filter(([asked]) => asked.msisdn === msisdn).map(([asked]) => asked.amountXaf);
    /** As once a day has passed: nothing asked so far counts in the 24 h any more. */
    const aDayPasses = async () => prisma.providerOperation.updateMany({ where: { kind: 'DISBURSE' }, data: { createdAt: new Date((await dbNow()).getTime() - 2 * DAY) } });

    // Nothing left over from the tests above waits to leave, nor counts in the day's limit.
    beforeEach(async () => {
      await send(30);
      await aDayPasses();
    });

    it('refunds while the shop’s payout is queued: the payout is not touched, what the reader got back never reaches the shop, and the next payout is what is left', async () => {
      const first = await paid('both-first');
      const sameShop = { id: first.storeId, owner: first.owner };
      const partial = await paid('both-partial', { prices: THREE, sameShop });
      const whole = await paid('both-whole', { sameShop });
      const msisdn = await payable(first);
      await releaseNow(first);
      await pass(0);
      expect(await payoutsOf(first)).toEqual([[14_000, 'QUEUED']]);

      await agreed(partial, [partial.itemIds[0]!]);
      await decided(whole);
      // Already released into that payout: the shop would owe it (08-15), nothing is refunded here.
      await refundOutcome(first);
      expect(await sweeps.sweep()).toBe(2);
      expect(await refundsOf(first)).toEqual([]);
      expect([await available(first), await balanceOf(prisma, 'PAYOUT_IN_FLIGHT', { storeId: first.storeId })]).toEqual([0, 14_000]);
      await send(20);
      expect(await payoutsOf(first)).toEqual([[14_000, 'PAID']]);
      expect(await onlyRefund(partial)).toMatchObject({ status: 'PAID', amountXaf: 4_520 });
      expect(await onlyRefund(whole)).toMatchObject({ status: 'PAID', amountXaf: 15_690 });

      // The partial one released pays the rest, the whole one nothing: one payout, of the rest alone.
      await releaseNow(partial);
      await releaseNow(whole);
      expect(await available(first)).toBe(10_000);
      await pass(1);
      await send(20);
      expect(await payoutsOf(first)).toEqual([[14_000, 'PAID'], [10_000, 'PAID']]);
      expect(sentTo(msisdn)).toEqual([14_000, 10_000]);
      expect([await available(first), await balanceOf(prisma, 'PAYOUT_IN_FLIGHT', { storeId: first.storeId })]).toEqual([0, 0]);
    });

    it('a refund above the batch’s 10 % waits, takes the room that frees before the next pass, and the batch counts it: neither stops the money or starves the other', async () => {
      const money = app.get<MoneyOutConfig>(MONEY_OUT_CONFIG);
      const dailyMaxXaf = money.dailyMaxXaf;
      // 20 000 F a day: the batch may fill 18 000 F, 2 000 F are kept for refunds.
      money.dailyMaxXaf = 20_000;
      try {
        const one = await paid('limit-one');
        const two = await paid('limit-two');
        const refunded = await paid('limit-refunded');
        await payable(one);
        await payable(two);
        await releaseNow(one);
        await releaseNow(two);
        await pass(0);
        await send(3);
        expect([await payoutsOf(one), await payoutsOf(two)]).toEqual([[[14_000, 'PAID']], []]);

        await decided(refunded);
        await sweeps.sweep();
        await pass(0, '10:10');
        await send(3);
        expect(await onlyRefund(refunded)).toMatchObject({ status: 'WAITING_OWNER', reason: 'DAILY_LIMIT' });
        expect(await payoutsOf(two)).toEqual([]);
        expect(await app.get(Disbursements).gate()).toMatchObject({ stopped: false });

        // The refunds' job runs every minute: it takes the room before the batch's next pass.
        await aDayPasses();
        await sweeps.sweep();
        expect(await onlyRefund(refunded)).toMatchObject({ status: 'QUEUED', reason: null });
        await pass(2);
        // 18 000 F less the refund queued: the shop takes what is left, not nothing, and never more.
        expect(await payoutsOf(two)).toEqual([[2_310, 'QUEUED']]);
        await send(6);
        expect(await onlyRefund(refunded)).toMatchObject({ status: 'PAID', paidXaf: 15_690 });
        expect(await payoutsOf(two)).toEqual([[2_310, 'PAID']]);
        expect(await app.get(Disbursements).gate()).toMatchObject({ stopped: false });

        await aDayPasses();
        await pass(3);
        await send(6);
        expect(await payoutsOf(two)).toEqual([[2_310, 'PAID'], [11_690, 'PAID']]);
        expect(await app.get(Disbursements).gate()).toMatchObject({ stopped: false });
        await aDayPasses();
      } finally {
        money.dailyMaxXaf = dailyMaxXaf;
      }
    });
  });
});
