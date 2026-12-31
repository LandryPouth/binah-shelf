import { type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ErrorReporter } from '../src/common/reporting/error-reporter.js';
import { balanceOf, credit, debit, Ledger, type LedgerLine, type LedgerOrigin, totals } from '../src/ledger/public/index.js';
import { OrderExpiry, OrderPayments } from '../src/orders/public/index.js';
import { PAYMENT_PROVIDER, type PaymentProvider, PaymentPoller } from '../src/payments/public/index.js';
import { Pricing } from '../src/pricing/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { StockHolds } from '../src/inventory/public/index.js';
import { cartWorld, READER_PASS } from './fixtures/cart-world.js';
import { expectLedger, forgetLedger } from './fixtures/ledger-world.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'ledger-e2e-';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** The simulated provider pays a number ending in 0. */
const PAYS = '671731450';
const ALL_TO_THE_READER = { commissionRateBps: 1000, providerFeeBps: 300, buyerShareBps: 10_000 };
type Tx = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('every payment received is booked (story 08-04), through the simulated provider', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let poller: PaymentPoller;
  let provider: PaymentProvider;
  let ledger: Ledger;
  const captured = vi.fn();
  let rates = ALL_TO_THE_READER;
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  let shop: { id: string };
  /** Readers whose account a test deletes: anonymised, no longer under the prefix. */
  const deleted: string[] = [];
  /** The orders of the running test: their ledger is checked when it ends (AC 12). */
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
    poller = app.get(PaymentPoller);
    provider = app.get<PaymentProvider>(PAYMENT_PROVIDER);
    ledger = app.get(Ledger);
    shop = await world.shop('Page 237');
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    captured.mockReset();
    rates = ALL_TO_THE_READER;
    await app.get(OrderPayments).settled();
    const ids = scenario.splice(0);
    if (ids.length > 0) await expectLedger(prisma, ids);
  });

  afterAll(async () => {
    const orders = await prisma.order.findMany({ where: { store: { slug: { startsWith: PREFIX } } }, select: { id: true } });
    const ids = orders.map((o) => o.id);
    await forgetLedger(prisma, ids);
    await prisma.providerOperation.deleteMany({ where: { intent: { orderId: { in: ids } } } });
    await prisma.paymentIntent.deleteMany({ where: { orderId: { in: ids } } });
    await prisma.auditEntry.deleteMany({ where: { subjectType: 'Order', subjectId: { in: ids } } });
    await world.cleanUp(deleted);
    await app.close();
  });

  /** An order of 13 000 F of books and 1 000 F of delivery awaiting payment: N1 (15 690 F) or, at a 50 % share, N2 (14 845 F). */
  async function order(label: string, at: { id: string } = shop) {
    const reader = await world.reader(label);
    const copy = await world.copy(at.id, 1, 13_000);
    await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    const { body } = await world.orderPickup(reader.cookie).expect(201);
    const row = await prisma.order.findUniqueOrThrow({ where: { ref: body.ref }, select: { id: true, buyerFeeXaf: true, holdExpiresAt: true } });
    const totalXaf = 14_000 + row.buyerFeeXaf;
    await prisma.order.update({ where: { id: row.id }, data: { deliveryFeeXaf: 1_000, totalXaf } });
    return { cookie: reader.cookie, readerId: reader.id, ref: body.ref as string, id: row.id, storeId: at.id, copyId: copy.id, totalXaf, holdExpiresAt: row.holdExpiresAt };
  }
  type Order = Awaited<ReturnType<typeof order>>;
  const pay = (o: Order) => http().post(`/v1/orders/${o.ref}/payments`).set('Cookie', o.cookie).send({ operator: 'MTN', msisdn: PAYS });
  const pollIn = (ms: number) => poller.poll(() => new Date(Date.now() + ms));
  /**
   * Orders asked, then all read once (402): the next read, 12 s from now, is their success. One read
   * for all: a read after each would read the earlier ones again, to their success.
   */
  async function askedAll(wanted: Array<[label: string, at?: { id: string }]>): Promise<Order[]> {
    const orders: Order[] = [];
    for (const [label, at] of wanted) {
      const o = await order(label, at);
      await pay(o).expect(202);
      orders.push(o);
      scenario.push(o.id);
    }
    await pollIn(6_000);
    for (const o of orders) expect((await operations(o.id))[0]).toMatchObject({ state: 'PENDING' });
    return orders;
  }
  const asked = async (label: string, at: { id: string } = shop) => (await askedAll([[label, at]]))[0]!;
  const operations = (orderId: string) => prisma.providerOperation.findMany({ where: { intent: { orderId } }, orderBy: { createdAt: 'asc' } });
  const orderRow = (id: string) => prisma.order.findUniqueOrThrow({ where: { id }, select: { status: true, paidAt: true } });
  const escrowOf = (orderId: string) => prisma.orderEscrow.findUnique({ where: { orderId } });
  const held = (o: Order) => balanceOf(prisma, 'ESCROW_HELD', { orderId: o.id });
  const suspense = (o: Order) => balanceOf(prisma, 'SUSPENSE', { orderId: o.id });
  /** The order's collections as booked: one entry per operation, its lines as stored (debit +, credit −). */
  async function booked(orderId: string) {
    const ids = (await operations(orderId)).map((o) => o.id);
    const transactions = await prisma.ledgerTransaction.findMany({ where: { originId: { in: ids } }, include: { entries: true }, orderBy: { createdAt: 'asc' } });
    return transactions.map((t) => ({
      originKind: t.originKind,
      originId: t.originId,
      lineCount: t.lineCount,
      lines: t.entries.map((e) => ({ account: e.account, amount: Number(e.amountXaf), orderId: e.orderId, storeId: e.storeId })).sort((a, b) => b.amount - a.amount),
    }));
  }
  const cash = (amount: number) => ({ account: 'PROVIDER_CASH', amount, orderId: null, storeId: null });
  const heldLine = (o: Order, amount: number) => ({ account: 'ESCROW_HELD', amount: -amount, orderId: o.id, storeId: o.storeId });
  const asideLine = (o: Order, amount: number) => ({ account: 'SUSPENSE', amount: -amount, orderId: o.id, storeId: null });

  /** The order's reservation, over since a minute (moved back whole: CHECKs keep creation before the end). */
  async function endHold(orderId: string) {
    const past = { createdAt: new Date(Date.now() - HOUR), expiresAt: new Date(Date.now() - MINUTE) };
    await prisma.stockReservation.updateMany({ where: { holderRef: orderId }, data: past });
    await prisma.order.update({ where: { id: orderId }, data: { createdAt: past.createdAt, holdExpiresAt: past.expiresAt } });
  }

  /** A second collection of an order already collected (the app never sends one): as if the reader paid twice. */
  async function paidAgain(o: Order) {
    const [first] = await operations(o.id);
    await prisma.providerOperation.create({ data: { intentId: first!.intentId, kind: 'COLLECT', state: 'ACCEPTED', idoper: `SIM-pays-${randomUUID()}`, nextPollAt: new Date(), createdAt: new Date() } });
    await pollIn(6_000);
    await pollIn(12_000);
  }

  it('AC 1: N1 paid: one entry from its operation, 15 690 F held, one escrow row, the order paid; N2 the same with 14 845 F', async () => {
    const n1 = await order('n1');
    rates = { ...ALL_TO_THE_READER, buyerShareBps: 5000 };
    const n2 = await order('n2');
    expect([n1.totalXaf, n2.totalXaf]).toEqual([15_690, 14_845]);
    for (const o of [n1, n2]) {
      await pay(o).expect(202);
      scenario.push(o.id);
    }
    await pollIn(6_000);
    expect(await booked(n1.id)).toEqual([]);
    expect(await escrowOf(n1.id)).toBeNull();

    await pollIn(12_000);
    for (const o of [n1, n2]) {
      const [operation] = await operations(o.id);
      expect(operation).toMatchObject({ state: 'SUCCEEDED', orderOutcome: 'PAID' });
      expect(await booked(o.id)).toEqual([{ originKind: 'COLLECTION', originId: operation!.id, lineCount: 2, lines: [cash(o.totalXaf), heldLine(o, o.totalXaf)] }]);
      expect(await held(o)).toBe(o.totalXaf);
      expect(await suspense(o)).toBe(0);
      expect(await escrowOf(o.id)).toEqual({ orderId: o.id, storeId: o.storeId, operationId: operation!.id, heldAt: operation!.settledAt, refundedBooksXaf: 0, refundBookedAt: null, closedAt: null, closedAs: null, lateAlertAt: null });
      expect((await orderRow(o.id)).status).toBe('PAID');
    }
  });

  it('AC 1: the amount booked is the one asked at « Payer », though the order’s total moved since', async () => {
    const o = await asked('moved');
    await prisma.order.update({ where: { id: o.id }, data: { deliveryFeeXaf: 1_500, totalXaf: o.totalXaf + 500 } });
    await pollIn(12_000);
    const [operation] = await operations(o.id);
    expect(operation).toMatchObject({ state: 'SUCCEEDED', orderOutcome: 'PAID' });
    expect(await booked(o.id)).toEqual([{ originKind: 'COLLECTION', originId: operation!.id, lineCount: 2, lines: [cash(15_690), heldLine(o, 15_690)] }]);
  });

  it('AC 2: paid for an order expired, cancelled, whose holds ran out or were released, or whose shop was suspended: set aside, no escrow, the order unmoved', async () => {
    const closed = await world.shop('Feuillets suspendus');
    const [expiredHold, released, swept, cancelled, suspended] = (await askedAll([['expired-hold'], ['released'], ['swept'], ['cancelled'], ['suspended', closed]])) as [Order, Order, Order, Order, Order];
    const cases: Array<{ outcome: string; status: string; o: Order; end: () => Promise<unknown> }> = [
      { outcome: 'EXPIRED', status: 'PENDING_PAYMENT', o: expiredHold, end: () => endHold(expiredHold.id) },
      { outcome: 'RELEASED', status: 'PENDING_PAYMENT', o: released, end: () => prisma.stockReservation.updateMany({ where: { holderRef: released.id }, data: { status: 'RELEASED', endedAt: new Date() } }) },
      { outcome: 'PAYMENT_EXPIRED', status: 'PAYMENT_EXPIRED', o: swept, end: () => prisma.order.update({ where: { id: swept.id }, data: { status: 'PAYMENT_EXPIRED' } }) },
      { outcome: 'CANCELLED', status: 'CANCELLED', o: cancelled, end: () => prisma.order.update({ where: { id: cancelled.id }, data: { status: 'CANCELLED' } }) },
      { outcome: 'SHOP_SUSPENDED', status: 'PENDING_PAYMENT', o: suspended, end: () => prisma.store.update({ where: { id: closed.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } }) },
    ];
    for (const { end } of cases) await end();
    await pollIn(12_000);
    for (const { o, outcome, status } of cases) {
      const [operation] = await operations(o.id);
      expect(operation, outcome).toMatchObject({ state: 'SUCCEEDED', orderOutcome: outcome });
      expect(await booked(o.id), outcome).toEqual([{ originKind: 'COLLECTION', originId: operation!.id, lineCount: 2, lines: [cash(15_690), asideLine(o, 15_690)] }]);
      expect(await suspense(o), outcome).toBe(15_690);
      expect(await held(o), outcome).toBe(0);
      expect(await escrowOf(o.id), outcome).toBeNull();
      expect((await orderRow(o.id)).status, outcome).toBe(status);
    }
  });

  it('AC 3: a success for an order already paid: set aside, the money held does not move', async () => {
    const o = await asked('twice');
    await pollIn(12_000);
    const escrow = await escrowOf(o.id);
    await paidAgain(o);
    const [first, second] = await operations(o.id);
    expect(second).toMatchObject({ state: 'SUCCEEDED', orderOutcome: 'ALREADY_PAID' });
    expect(await booked(o.id)).toEqual([
      { originKind: 'COLLECTION', originId: first!.id, lineCount: 2, lines: [cash(15_690), heldLine(o, 15_690)] },
      { originKind: 'COLLECTION', originId: second!.id, lineCount: 2, lines: [cash(15_690), asideLine(o, 15_690)] },
    ]);
    expect([await held(o), await suspense(o)]).toEqual([15_690, 15_690]);
    expect(await escrowOf(o.id)).toEqual(escrow);
  });

  it('AC 3: paid by something else first (ALREADY_PAID, nothing held before): the whole payment is set aside', async () => {
    const o = await asked('by-hand');
    expect(await app.get(OrderPayments).markPaid(o.id)).toMatchObject({ ok: true });
    await pollIn(12_000);
    expect((await operations(o.id))[0]).toMatchObject({ orderOutcome: 'ALREADY_PAID' });
    expect([await held(o), await suspense(o)]).toEqual([0, 15_690]);
    expect(await escrowOf(o.id)).toBeNull();
  });

  it('AC 4: two instances settling the same operation at the same time book it once', async () => {
    const o = await asked('two-instances');
    const idoper = (await operations(o.id))[0]!.idoper!;
    const real = provider.status.bind(provider);
    let waiting = 0;
    let release = () => {};
    const both = new Promise<void>((resolve) => (release = resolve));
    const read = vi.spyOn(provider, 'status').mockImplementation(async (id) => {
      if (id !== idoper) return real(id);
      // Each holds its answer until the other has read too: both then settle together.
      if (++waiting === 2) release();
      await both;
      return { kind: 'succeeded' };
    });
    // The second run is past the first one's lease: both claim the operation.
    const first = pollIn(12_000);
    await wait(300);
    await Promise.all([first, pollIn(5 * MINUTE)]);
    expect(read.mock.calls.filter(([id]) => id === idoper)).toHaveLength(2);
    expect(await booked(o.id)).toHaveLength(1);
    expect(await held(o)).toBe(15_690);
  });

  it('AC 4: an answer lost after the commit: one entry, and the next runs add none', async () => {
    const o = await asked('lost');
    const operationId = (await operations(o.id))[0]!.id;
    const real = prisma.$transaction.bind(prisma) as (...args: unknown[]) => Promise<unknown>;
    let lost = 0;
    const transactions = vi.spyOn(prisma, '$transaction').mockImplementation((async (...args: unknown[]) => {
      const done = await real(...args);
      const row = await prisma.providerOperation.findUniqueOrThrow({ where: { id: operationId }, select: { state: true } });
      if (row.state === 'SUCCEEDED' && lost === 0) {
        lost++;
        throw new Error('the connection dropped after the commit');
      }
      return done;
    }) as never);
    await pollIn(12_000);
    transactions.mockRestore();
    expect(lost).toBe(1);
    await pollIn(HOUR);
    expect(await booked(o.id)).toHaveLength(1);
    expect((await orderRow(o.id)).status).toBe('PAID');
  });

  it('AC 4: the same success is never booked twice, even if its operation were followed again', async () => {
    const o = await asked('replayed');
    await pollIn(12_000);
    const operationId = (await operations(o.id))[0]!.id;
    // As if the operation's end had been lost: the order is paid, so the read would set the money aside.
    await prisma.providerOperation.update({ where: { id: operationId }, data: { state: 'PENDING', settledAt: null, orderOutcome: null, nextPollAt: new Date() } });
    await pollIn(12_000);
    expect(await booked(o.id)).toHaveLength(1);
    expect((await operations(o.id))[0]).toMatchObject({ state: 'PENDING', orderOutcome: null });
    expect(captured.mock.calls.map(([, context]) => context.errorCode)).toContain('PAYMENT_POLL_FAILED');
    // Put back as it was settled, for the check of the ledger.
    await prisma.providerOperation.update({ where: { id: operationId }, data: { state: 'SUCCEEDED', settledAt: new Date(), orderOutcome: 'PAID', nextPollAt: null } });
  });

  it.each<[string, (o: Order, lines: readonly LedgerLine[]) => LedgerLine[]]>([
    ['by `post`, before it writes', (_, lines) => lines.map((line, i) => (i === 0 ? { ...line, amountXaf: line.amountXaf - 1 } : line))],
    ['by the database, as the line is written', (_, lines) => lines.map((line) => (line.account === 'ESCROW_HELD' ? { account: line.account, side: line.side, amountXaf: line.amountXaf } : line))],
    ['by the database, at the commit', (o) => [credit('PROVIDER_CASH', o.totalXaf), debit('ESCROW_HELD', o.totalXaf, { orderId: o.id, storeId: o.storeId })]],
  ])('AC 5: a booking refused %s keeps nothing; the next read books it all', async (label, spoil) => {
    const o = await asked(`refused-${label.length}`);
    const told = vi.spyOn(app.get(OrderPayments) as unknown as { tellShop(id: string, ref: string): void }, 'tellShop');
    const real = ledger.post.bind(ledger);
    const post = vi.spyOn(ledger, 'post').mockImplementation((tx, entry) => real(tx, { origin: entry.origin, lines: spoil(o, entry.lines) }));
    await pollIn(12_000);
    expect(post).toHaveBeenCalled();
    const [operation] = await operations(o.id);
    expect(operation).toMatchObject({ state: 'PENDING', orderOutcome: null, settledAt: null });
    expect(operation!.nextPollAt).not.toBeNull();
    expect((await prisma.paymentIntent.findFirstOrThrow({ where: { orderId: o.id } })).status).toBe('OPEN');
    expect(await orderRow(o.id)).toEqual({ status: 'PENDING_PAYMENT', paidAt: null });
    expect(await prisma.listing.findUniqueOrThrow({ where: { id: o.copyId }, select: { quantity: true, reservedQuantity: true } })).toEqual({ quantity: 1, reservedQuantity: 1 });
    expect(await prisma.auditEntry.count({ where: { subjectId: o.id, action: 'PAYMENT_SUCCEEDED' } })).toBe(0);
    expect(told).not.toHaveBeenCalled();
    expect(await booked(o.id)).toEqual([]);
    expect(await escrowOf(o.id)).toBeNull();
    expect(captured.mock.calls.map(([, context]) => context.errorCode)).toContain('PAYMENT_POLL_FAILED');

    post.mockRestore();
    await pollIn(25_000);
    expect((await orderRow(o.id)).status).toBe('PAID');
    expect(await booked(o.id)).toHaveLength(1);
    expect(await escrowOf(o.id)).not.toBeNull();
    expect(told).toHaveBeenCalledTimes(1);
  });

  describe('AC 10: at the same time as the settlement, no deadlock, and the ledger follows the order’s end', () => {
    /** Nothing was retried nor failed: a deadlock would be, and then pass. */
    function watch() {
      const warned: string[] = [];
      vi.spyOn(Logger.prototype, 'warn').mockImplementation((line: unknown) => void warned.push(String(line)));
      return () => {
        expect(warned.filter((line) => line.includes('trying again'))).toEqual([]);
        expect(captured.mock.calls.map(([, context]) => context.errorCode)).not.toContain('PAYMENT_POLL_FAILED');
      };
    }
    /** The settlement starts while `work` is not committed yet, and waits for it. */
    async function settleDuring(work: (tx: Tx) => Promise<unknown>) {
      let polled: Promise<number> | undefined;
      await prisma.$transaction(async (tx) => {
        await work(tx);
        polled = pollIn(12_000);
        await wait(400);
      });
      await polled;
    }
    const aside = async (o: Order, outcome: string) => {
      expect((await operations(o.id))[0]).toMatchObject({ state: 'SUCCEEDED', orderOutcome: outcome });
      expect([await held(o), await suspense(o)]).toEqual([0, o.totalXaf]);
    };
    const kept = async (o: Order) => {
      expect((await operations(o.id))[0]).toMatchObject({ state: 'SUCCEEDED', orderOutcome: 'PAID' });
      expect([await held(o), await suspense(o)]).toEqual([o.totalXaf, 0]);
    };

    it('an expiry committed first: set aside', async () => {
      const o = await asked('expiry-first');
      const clean = watch();
      await settleDuring((tx) => app.get(OrderExpiry).expireIn(tx, { id: o.id, status: 'PENDING_PAYMENT', holdExpiresAt: o.holdExpiresAt }, new Date(o.holdExpiresAt.getTime() + 1)));
      await aside(o, 'PAYMENT_EXPIRED');
      clean();
    });

    it('the expiry sweep running with it: held or set aside, whichever won', async () => {
      const orders = await askedAll([['expiry-1'], ['expiry-2'], ['expiry-3'], ['expiry-4']]);
      const clean = watch();
      await Promise.all([pollIn(12_000), app.get(OrderExpiry).expireOverdue(new Date(Date.now() + 20 * MINUTE))]);
      for (const o of orders) {
        if ((await orderRow(o.id)).status === 'PAID') await kept(o);
        else await aside(o, 'PAYMENT_EXPIRED');
      }
      clean();
    });

    /**
     * The settlement first, forced: stopped inside its transaction with its order and shop locked,
     * nothing of the payment written yet; `other` then starts, and is seen waiting for the database
     * before the settlement goes on. Without that lock `other` ends first, and this answers false.
     */
    async function duringSettlement(other: () => Promise<unknown>): Promise<boolean> {
      const holds = app.get(StockHolds);
      const real = holds.convertHolderToSaleIn.bind(holds);
      let reached = () => {};
      const stopped = new Promise<void>((resolve) => (reached = resolve));
      let release = () => {};
      const gate = new Promise<void>((resolve) => (release = resolve));
      const sale = vi.spyOn(holds, 'convertHolderToSaleIn').mockImplementationOnce(async (...args) => {
        reached();
        await gate;
        return real(...args);
      });
      const polled = pollIn(12_000);
      await stopped;
      let ended = false;
      const second = other().finally(() => (ended = true));
      let waited = false;
      const deadline = Date.now() + 3_000;
      while (!ended && !waited && Date.now() < deadline) {
        const blocked = await prisma.$queryRaw<unknown[]>`
          SELECT 1 FROM pg_stat_activity WHERE "datname" = current_database() AND cardinality(pg_blocking_pids("pid")) > 0`;
        waited = blocked.length > 0;
      }
      release();
      await Promise.all([polled, second]);
      sale.mockRestore();
      return waited;
    }

    it('the settlement first: the expiry sweep waits for it, and leaves the order paid', async () => {
      const o = await asked('before-sweep');
      const clean = watch();
      expect(await duringSettlement(() => app.get(OrderExpiry).expireOverdue(new Date(Date.now() + 20 * MINUTE)))).toBe(true);
      expect((await orderRow(o.id)).status).toBe('PAID');
      await kept(o);
      clean();
    });

    it('the settlement first: a suspension of the shop waits for it, and the money stays held', async () => {
      const store = await world.shop('Feuillets après paiement');
      const o = await asked('before-suspension', store);
      const clean = watch();
      expect(await duringSettlement(async () => prisma.store.update({ where: { id: store.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } }))).toBe(true);
      expect((await orderRow(o.id)).status).toBe('PAID');
      expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id }, select: { status: true } })).status).toBe('SUSPENDED');
      await kept(o);
      clean();
    });

    it('a cancellation committed first: set aside', async () => {
      const o = await asked('cancel-first');
      const clean = watch();
      await settleDuring(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${o.id}::uuid FOR UPDATE`;
        await tx.order.update({ where: { id: o.id }, data: { status: 'CANCELLED' } });
      });
      await aside(o, 'CANCELLED');
      clean();
    });

    it('the reader’s cancel asked while it settles: refused, the money held', async () => {
      for (const round of [1, 2, 3]) {
        const o = await asked(`cancel-${round}`);
        const clean = watch();
        const [, cancelled] = await Promise.all([pollIn(12_000), http().post(`/v1/orders/${o.ref}/cancel`).set('Cookie', o.cookie)]);
        expect(cancelled.status).toBe(409);
        await kept(o);
        clean();
      }
    });

    it('a suspension of the shop: committed first, set aside; asked at the same time, held or set aside', async () => {
      const first = await world.shop('Feuillets à suspendre');
      const o = await asked('suspend-first', first);
      let clean = watch();
      await settleDuring((tx) => tx.store.update({ where: { id: first.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } }));
      await aside(o, 'SHOP_SUSPENDED');
      clean();
      for (const round of [1, 2, 3]) {
        const store = await world.shop(`Feuillets ${round}`);
        const raced = await asked(`suspend-${round}`, store);
        clean = watch();
        await Promise.all([pollIn(12_000), prisma.store.update({ where: { id: store.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } })]);
        if ((await orderRow(raced.id)).status === 'PAID') await kept(raced);
        else await aside(raced, 'SHOP_SUSPENDED');
        clean();
      }
    });

    it('a new « Payer » at the same time: the same payment, held once, nothing sent again', async () => {
      for (const round of [1, 2, 3]) {
        const o = await asked(`payer-${round}`);
        const clean = watch();
        const sent = vi.spyOn(provider, 'collect');
        sent.mockClear();
        const [, again] = await Promise.all([pollIn(12_000), pay(o)]);
        expect(again.status).toBe(202);
        expect(sent).not.toHaveBeenCalled();
        expect(await operations(o.id)).toHaveLength(1);
        await kept(o);
        expect(await booked(o.id)).toHaveLength(1);
        clean();
      }
    });

    it('the reader’s account deleted at the same time: the money held, its lines kept', async () => {
      for (const round of [1, 2, 3]) {
        const o = await asked(`delete-${round}`);
        const clean = watch();
        deleted.push(o.readerId);
        const [, gone] = await Promise.all([pollIn(12_000), http().delete('/v1/me').set('Cookie', o.cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS })]);
        expect(gone.status).toBe(204);
        await kept(o);
        expect(await booked(o.id)).toHaveLength(1);
        clean();
      }
    });
  });

  it('AC 11: an order paid by the dev script, or before this story: no line, no escrow row, nothing fails', async () => {
    const o = await order('mark-paid');
    scenario.push(o.id);
    expect(await app.get(OrderPayments).markPaid(o.id)).toMatchObject({ ok: true, status: 'PAID' });
    expect(await booked(o.id)).toEqual([]);
    expect(await prisma.ledgerEntry.count({ where: { orderId: o.id } })).toBe(0);
    expect(await escrowOf(o.id)).toBeNull();
    expect(await held(o)).toBe(0);
  });

  it('AC 12: the check itself sees a payment with no entry', async () => {
    const o = await asked('forgotten');
    await pollIn(12_000);
    await expect(expectLedger(prisma, [o.id])).resolves.toEqual({ successes: 1 });
    await forgetLedger(prisma, [o.id]);
    await expect(expectLedger(prisma, [o.id])).rejects.toThrow(/is booked once/);
    // Forgotten on purpose: not checked again when the test ends.
    scenario.length = 0;
    // The triggers are on again once `forgetLedger` has finished.
    const other = await asked('kept');
    await pollIn(12_000);
    await expect(prisma.ledgerEntry.deleteMany({ where: { orderId: other.id } })).rejects.toThrow();
    expect(await prisma.ledgerEntry.count({ where: { orderId: other.id } })).toBe(1);
  });

  describe('`post`, the only way in', () => {
    /** An order nobody pays: lines of these tests are about it, and go with it at the end. */
    const lines = (o: Order, amount: number): LedgerLine[] => [debit('PROVIDER_CASH', amount), credit('ESCROW_HELD', amount, { orderId: o.id, storeId: o.storeId })];
    const origin = (): LedgerOrigin => ({ kind: 'PROVIDER_FEE', id: randomUUID() });
    const post = (from: LedgerOrigin, entry: LedgerLine[]) => prisma.$transaction((tx) => ledger.post(tx, { origin: from, lines: entry }));
    const count = (from: LedgerOrigin) => prisma.ledgerEntry.count({ where: { transaction: { originId: from.id } } });

    it('AC 8: the same origin with the same lines answers `already` and writes nothing, in any order of the lines; other lines throw', async () => {
      const o = await order('post');
      const from = origin();
      expect(await post(from, lines(o, 500))).toBe('posted');
      expect(await post(from, lines(o, 500))).toBe('already');
      expect(await post(from, [...lines(o, 500)].reverse())).toBe('already');
      // Twice in one transaction too.
      const again = origin();
      expect(await prisma.$transaction(async (tx) => [await ledger.post(tx, { origin: again, lines: lines(o, 5) }), await ledger.post(tx, { origin: again, lines: lines(o, 5) })])).toEqual(['posted', 'already']);
      for (const other of [lines(o, 501), [...lines(o, 500), ...lines(o, 1)], [debit('PROVIDER_CASH', 500), credit('SUSPENSE', 500, { orderId: o.id })]]) {
        await expect(post(from, other)).rejects.toThrow(/already holds other lines/);
      }
      expect(await count(from)).toBe(2);
      expect(await held(o)).toBe(505);
    });

    it('AC 8: the same origin at the same time: one books, the other waits for it and answers `already`', async () => {
      const o = await order('post-race');
      const from = origin();
      let second: Promise<string> | undefined;
      await prisma.$transaction(async (tx) => {
        expect(await ledger.post(tx, { origin: from, lines: lines(o, 700) })).toBe('posted');
        second = post(from, lines(o, 700));
        await wait(400);
      });
      expect(await second).toBe('already');
      expect(await count(from)).toBe(2);
      const many = origin();
      const answers = await Promise.all([1, 2, 3, 4, 5].map(() => post(many, lines(o, 7))));
      expect([...answers].sort()).toEqual(['already', 'already', 'already', 'already', 'posted']);
      expect(await count(many)).toBe(2);
    });

    it('refuses before writing what is not an entry, and outside a transaction keeps nothing', async () => {
      const o = await order('post-refused');
      const from = origin();
      await expect(post(from, [debit('PROVIDER_CASH', 5)])).rejects.toThrow(/two lines or more/);
      await expect(post(from, [debit('PROVIDER_CASH', 5), credit('PLATFORM_REVENUE', 4)])).rejects.toThrow(/sum to 0/);
      await expect(post(from, [debit('PROVIDER_CASH', -5), credit('PLATFORM_REVENUE', -5)])).rejects.toThrow(/whole number above 0/);
      await expect(ledger.post(prisma as unknown as Tx, { origin: from, lines: lines(o, 5) })).rejects.toThrow(/has 0 lines, 2 expected/);
      expect(await prisma.ledgerTransaction.count({ where: { originId: from.id } })).toBe(0);
    });

    it('AC 9: 3 000 000 000 F is read back exactly; `totals` answers each account on its natural side', async () => {
      const o = await order('post-big');
      const before = await totals(prisma);
      await post(origin(), lines(o, 3_000_000_000));
      expect(await held(o)).toBe(3_000_000_000);
      expect(await balanceOf(prisma, 'ESCROW_HELD', { orderId: o.id, storeId: o.storeId })).toBe(3_000_000_000);
      expect(await balanceOf(prisma, 'ESCROW_HELD', { orderId: randomUUID() })).toBe(0);
      const after = await totals(prisma);
      expect(after.PROVIDER_CASH - before.PROVIDER_CASH).toBe(3_000_000_000);
      expect(after.ESCROW_HELD - before.ESCROW_HELD).toBe(3_000_000_000);
      expect(after.PAYOUT_IN_FLIGHT).toBe(before.PAYOUT_IN_FLIGHT);
      expect(Object.keys(after)).toHaveLength(9);
    });

    it('a balance asked for an order or a shop that was not given is refused, never everyone’s', async () => {
      await expect(balanceOf(prisma, 'SHOP_AVAILABLE', { storeId: undefined })).rejects.toThrow(/without a value/);
      await expect(balanceOf(prisma, 'ESCROW_HELD', { orderId: '' })).rejects.toThrow(/without a value/);
    });
  });
});
