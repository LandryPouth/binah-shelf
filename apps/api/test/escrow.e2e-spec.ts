import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AuditService } from '../src/audit/public/index.js';
import { ErrorReporter } from '../src/common/reporting/error-reporter.js';
import { DisputesService, OwnerDisputes } from '../src/disputes/public/index.js';
import { balanceOf, credit, debit, Ledger } from '../src/ledger/public/index.js';
import { OrderPayments } from '../src/orders/public/index.js';
import { databaseNow, EscrowRelease, PaymentPoller } from '../src/payments/public/index.js';
import { Pricing } from '../src/pricing/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld, READER_PASS } from './fixtures/cart-world.js';
import { expectLedger, forgetLedger } from './fixtures/ledger-world.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'escrow-e2e-';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** The simulated provider pays a number ending in 0. */
const PAYS = '671731450';
const TEXT = 'Il manque un livre dans le colis remis.';

/** 10 % + 3 % on the reader (N1), shared (N2), an order of before 08-03 (10 % on the shop), 0 %. */
const N1 = { commissionRateBps: 1000, providerFeeBps: 300, buyerShareBps: 10_000 };
const N2 = { commissionRateBps: 1000, providerFeeBps: 300, buyerShareBps: 5000 };
const OLD = { commissionRateBps: 1000, providerFeeBps: 0, buyerShareBps: 0 };
const FREE = { commissionRateBps: 0, providerFeeBps: 0, buyerShareBps: 10_000 };

type Tx = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const gate = () => {
  let open = () => {};
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { open, promise };
};

describe('the release of the escrow (story 08-13), through the simulated provider', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let release: EscrowRelease;
  let poller: PaymentPoller;
  let ledger: Ledger;
  let audit: AuditService;
  const captured = vi.fn();
  let rates = N1;
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  /** Accounts a test deletes: anonymised, no longer under the prefix. */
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
    release = app.get(EscrowRelease);
    poller = app.get(PaymentPoller);
    ledger = app.get(Ledger);
    audit = app.get(AuditService);
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    captured.mockReset();
    rates = N1;
    await app.get(OrderPayments).settled();
    const ids = scenario.splice(0);
    if (ids.length > 0) await expectLedger(prisma, ids);
  });

  afterAll(async () => {
    const orders = await prisma.order.findMany({ where: { store: { slug: { startsWith: PREFIX } } }, select: { id: true } });
    const ids = orders.map((o) => o.id);
    await forgetLedger(prisma, ids);
    const disputes = await prisma.dispute.findMany({ where: { orderId: { in: ids } }, select: { id: true } });
    await prisma.notification.deleteMany({ where: { refType: 'Dispute', refId: { in: disputes.map((d) => d.id) } } });
    await prisma.dispute.deleteMany({ where: { orderId: { in: ids } } });
    await prisma.providerOperation.deleteMany({ where: { intent: { orderId: { in: ids } } } });
    await prisma.paymentIntent.deleteMany({ where: { orderId: { in: ids } } });
    await prisma.auditEntry.deleteMany({ where: { subjectType: 'Order', subjectId: { in: ids } } });
    await world.cleanUp(deleted);
    await app.close();
  });

  /** A shop with its own owner (a SELLER), so its balance is a test's alone. */
  async function shop(label: string) {
    const owner = await world.reader(`owner-${label}`);
    await prisma.user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() } });
    const store = await world.shop(`Boutique ${label}`);
    await prisma.store.update({ where: { id: store.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id } });
    return { id: store.id, owner };
  }

  /** An order of 13 000 F of books and 1 000 F of delivery at its own shop, awaiting payment, at the rates now set. */
  async function order(label: string) {
    const at = await shop(label);
    const reader = await world.reader(label);
    const copy = await world.copy(at.id, 1, 13_000);
    await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    const { body } = await world.orderPickup(reader.cookie).expect(201);
    const row = await prisma.order.findUniqueOrThrow({ where: { ref: body.ref }, select: { id: true, buyerFeeXaf: true } });
    const totalXaf = 14_000 + row.buyerFeeXaf;
    await prisma.order.update({ where: { id: row.id }, data: { deliveryFeeXaf: 1_000, totalXaf } });
    return { id: row.id, ref: body.ref as string, totalXaf, storeId: at.id, owner: at.owner, reader };
  }
  type Order = Awaited<ReturnType<typeof order>>;

  /** One paid order per label, through « Payer » and the job's two reads: its money held. */
  async function paid(wanted: Array<[label: string, at?: typeof N1]>): Promise<Order[]> {
    const orders: Order[] = [];
    for (const [label, at] of wanted) {
      rates = at ?? N1;
      const o = await order(label);
      await http().post(`/v1/orders/${o.ref}/payments`).set('Cookie', o.reader.cookie).send({ operator: 'MTN', msisdn: PAYS }).expect(202);
      orders.push(o);
      scenario.push(o.id);
    }
    await poller.poll(() => new Date(Date.now() + 6_000));
    await poller.poll(() => new Date(Date.now() + 12_000));
    for (const o of orders) expect((await orderRow(o.id)).status).toBe('PAID');
    return orders;
  }
  const one = async (label: string, at?: typeof N1) => (await paid([[label, at]]))[0]!;

  const dbNow = () => prisma.$transaction((tx) => databaseNow(tx));
  const orderRow = (id: string) => prisma.order.findUniqueOrThrow({ where: { id }, select: { status: true, handedOverAt: true } });
  /** Handed over `ago` ms ago on the database's clock, as the handover writes it. */
  async function handOver(o: Order, ago: number): Promise<Date> {
    const handedOverAt = new Date((await dbNow()).getTime() - ago);
    await prisma.order.update({ where: { id: o.id }, data: { status: 'HANDED_OVER', acceptedAt: new Date(handedOverAt.getTime() - HOUR), readyAt: new Date(handedOverAt.getTime() - MINUTE), handedOverAt } });
    return handedOverAt;
  }
  const DUE = 30 * HOUR;

  const escrowOf = (orderId: string) => prisma.orderEscrow.findUniqueOrThrow({ where: { orderId } });
  const held = (o: Order) => balanceOf(prisma, 'ESCROW_HELD', { orderId: o.id });
  const available = (o: Order) => balanceOf(prisma, 'SHOP_AVAILABLE', { storeId: o.storeId });
  const journal = (orderId: string, action = 'ESCROW_RELEASED') => prisma.auditEntry.count({ where: { subjectType: 'Order', subjectId: orderId, action } });
  /** The order's releases as booked: each entry's lines as stored (debit +, credit −), by account. */
  async function releasesOf(orderId: string) {
    const rows = await prisma.ledgerTransaction.findMany({ where: { originKind: 'ESCROW_RELEASE', originId: orderId }, include: { entries: true } });
    return rows.map((row) => row.entries.map((e) => ({ account: e.account, amount: Number(e.amountXaf), orderId: e.orderId, storeId: e.storeId })).sort((a, b) => a.account.localeCompare(b.account)));
  }
  /** An entry of release as written by hand: held taken, our revenue and the shop's money given. */
  const entry = (o: Order, heldXaf: number, revenueXaf: number, shopXaf: number) => [
    { account: 'ESCROW_HELD', amount: heldXaf, orderId: o.id, storeId: o.storeId },
    ...(revenueXaf > 0 ? [{ account: 'PLATFORM_REVENUE', amount: -revenueXaf, orderId: o.id, storeId: null }] : []),
    { account: 'SHOP_AVAILABLE', amount: -shopXaf, orderId: o.id, storeId: o.storeId },
  ];
  const kept = async (o: Order, xaf = o.totalXaf) => {
    expect(await releasesOf(o.id)).toEqual([]);
    expect(await escrowOf(o.id)).toMatchObject({ closedAt: null, closedAs: null });
    expect(await held(o)).toBe(xaf);
    expect(await available(o)).toBe(0);
    expect(await journal(o.id)).toBe(0);
  };
  const releasedOnce = async (o: Order, heldXaf: number, revenueXaf: number, shopXaf: number) => {
    expect(await releasesOf(o.id)).toEqual([entry(o, heldXaf, revenueXaf, shopXaf)]);
    expect(await escrowOf(o.id)).toMatchObject({ closedAs: 'RELEASED', closedAt: expect.any(Date) });
    expect(await held(o)).toBe(0);
    expect(await available(o)).toBe(shopXaf);
    expect(await journal(o.id)).toBe(1);
  };
  const codes = () => captured.mock.calls.map(([, context]) => context.errorCode as string);

  /** The reader opens « il manque un livre » on an order handed over two hours ago. */
  async function disputed(o: Order, body: object = { reason: 'MISSING_BOOK', text: TEXT }) {
    if ((await orderRow(o.id)).status !== 'HANDED_OVER') await handOver(o, 2 * HOUR);
    const res = await http().post(`/v1/orders/${o.ref}/dispute`).set('Cookie', o.reader.cookie).send(body).expect(201);
    return res.body.dispute.id as string;
  }
  /** Accepted 4 days ago and not handed over: « pas reçu » may be said. */
  async function readySince4Days(o: Order) {
    const at = new Date(Date.now() - 4 * DAY);
    await prisma.order.update({ where: { id: o.id }, data: { status: 'READY_FOR_HANDOVER', acceptedAt: at, readyAt: at } });
  }
  const resolve = (o: Order) => http().post(`/v1/orders/${o.ref}/dispute/resolve`).set('Cookie', o.reader.cookie).send().expect(200);
  const shopRefunds = async (o: Order) => {
    const items = await prisma.orderItem.findMany({ where: { orderId: o.id }, select: { id: true } });
    await http().post(`/v1/seller/orders/${o.ref}/dispute/refund`).set('Cookie', o.owner.cookie).send({ itemIds: items.map((i) => i.id) }).expect(200);
  };
  const escalated = (disputeId: string) => prisma.dispute.update({ where: { id: disputeId }, data: { status: 'ESCALATED', escalatedBy: 'SYSTEM', escalatedAt: new Date() } });
  async function admin(label: string) {
    const account = await world.reader(`admin-${label}`);
    await prisma.user.update({ where: { id: account.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
    return account;
  }
  const decide = (adminId: string, disputeId: string, outcome: 'REFUND_ALL' | 'NO_REFUND') =>
    app.get(OwnerDisputes).decide(adminId, disputeId, { outcome, decidedAgainst: 'NONE', reason: 'Décidé après lecture des deux parties.' });

  /** 08-07's booking of a refund of 4 000 F of books before the release (L9, L12), as it will write it. */
  async function bookRefund(o: Order, amountXaf: number) {
    await prisma.$transaction(async (tx) => {
      await tx.orderEscrow.update({ where: { orderId: o.id }, data: { refundedBooksXaf: 4_000, refundBookedAt: new Date() } });
      await ledger.post(tx, {
        origin: { kind: 'REFUND_OWED', id: randomUUID() },
        lines: [debit('ESCROW_HELD', amountXaf, { orderId: o.id, storeId: o.storeId }), credit('REFUNDS_PENDING', amountXaf, { orderId: o.id })],
      });
    });
  }

  it('AC 1: N1 handed over 24 h 04 ago: nothing moves; 24 h 05: L5, the shop has 14 000 F, our revenue 1 690 F, held 0, one journal line', async () => {
    const o = await one('ac1');
    await handOver(o, 24 * HOUR + 4 * MINUTE);
    await release.releaseDue();
    await kept(o, 15_690);

    await handOver(o, 24 * HOUR + 5 * MINUTE);
    await release.releaseDue();
    await releasedOnce(o, 15_690, 1_690, 14_000);
    const line = await prisma.auditEntry.findFirstOrThrow({ where: { subjectId: o.id, action: 'ESCROW_RELEASED' } });
    expect(line).toMatchObject({ actorId: '00000000-0000-0000-0000-000000000000', after: { orderRef: o.ref, amountXaf: 15_690 } });
  });

  it('AC 1: N2 (L6), an order of before 08-03 (L7) and one at 0 % (L8) released to the franc', async () => {
    const [n2, old, free] = (await paid([['ac1-n2', N2], ['ac1-old', OLD], ['ac1-free', FREE]])) as [Order, Order, Order];
    expect([n2.totalXaf, old.totalXaf, free.totalXaf]).toEqual([14_845, 14_000, 14_000]);
    for (const o of [n2, old, free]) await handOver(o, DUE);
    await release.releaseDue();
    await releasedOnce(n2, 14_845, 1_690, 13_155);
    await releasedOnce(old, 14_000, 1_300, 12_700);
    await releasedOnce(free, 14_000, 0, 14_000);
  });

  it('AC 1: an order not handed over, whatever its age, keeps its money', async () => {
    const [waiting, accepted, ready] = (await paid([['ac1-paid'], ['ac1-accepted'], ['ac1-ready']])) as [Order, Order, Order];
    const at = new Date(Date.now() - 30 * DAY);
    await prisma.order.update({ where: { id: accepted.id }, data: { status: 'ACCEPTED', acceptedAt: at, handedOverAt: at } });
    await prisma.order.update({ where: { id: ready.id }, data: { status: 'READY_FOR_HANDOVER', acceptedAt: at, readyAt: at } });
    await release.releaseDue();
    for (const o of [waiting, accepted, ready]) await kept(o);
  });

  it('AC 2: two jobs at the same time, the second waiting for the first: one release, one journal line, no error', async () => {
    const o = await one('ac2-two');
    await handOver(o, DUE);
    const inside = gate();
    const go = gate();
    const real = audit.record.bind(audit);
    vi.spyOn(audit, 'record').mockImplementation(async (tx, line) => {
      if (line.action === 'ESCROW_RELEASED' && line.subjectId === o.id) {
        inside.open();
        await go.promise;
      }
      return real(tx, line);
    });
    const first = release.releaseDue();
    await inside.promise;
    let secondDone = false;
    const second = release.releaseDue().finally(() => (secondDone = true));
    await wait(500);
    expect(secondDone, 'the second waits for the order’s lock').toBe(false);
    go.open();
    await Promise.all([first, second]);
    await releasedOnce(o, 15_690, 1_690, 14_000);
    expect(codes()).toEqual([]);
  });

  it('AC 2: two instances fire the same run: one runs, the other is skipped; run again later: nothing more', async () => {
    const o = await one('ac2-lock');
    await handOver(o, DUE);
    const runs = await Promise.all([release.run(), release.run()]);
    expect(runs.map((r) => r.status).sort()).toEqual(['ran', 'skipped']);
    await releasedOnce(o, 15_690, 1_690, 14_000);
    await release.releaseDue();
    await releasedOnce(o, 15_690, 1_690, 14_000);
    expect(codes()).toEqual([]);
  }, 30_000);

  it('AC 2: an answer lost after the commit: released once, the next run adds nothing', async () => {
    const o = await one('ac2-lost');
    await handOver(o, DUE);
    const real = prisma.$transaction.bind(prisma) as (...args: unknown[]) => Promise<unknown>;
    let lost = 0;
    const spy = vi.spyOn(prisma, '$transaction').mockImplementation((async (...args: unknown[]) => {
      const done = await real(...args);
      const row = await prisma.orderEscrow.findUniqueOrThrow({ where: { orderId: o.id }, select: { closedAt: true } });
      if (row.closedAt && lost === 0) {
        lost++;
        throw new Error('the connection dropped after the commit');
      }
      return done;
    }) as never);
    await release.releaseDue();
    spy.mockRestore();
    expect(lost).toBe(1);
    expect(codes()).toContain('ESCROW_RELEASE_FAILED');
    await release.releaseDue();
    await releasedOnce(o, 15_690, 1_690, 14_000);
  });

  /** Runs `hook` once, right after the release's first `model.method` read inside its transaction. */
  function afterTheRead(model: 'orderEscrow' | 'dispute', methods: string[], hook: () => Promise<unknown>) {
    const real = prisma.$transaction.bind(prisma) as (...args: unknown[]) => Promise<unknown>;
    let done = false;
    const wrap = (tx: Tx) =>
      new Proxy(tx, {
        get(target, key) {
          const value = Reflect.get(target, key) as Record<string, (...args: unknown[]) => Promise<unknown>>;
          if (key !== model) return value;
          return new Proxy(value, {
            get(delegate, name) {
              const call = Reflect.get(delegate, name) as (...args: unknown[]) => Promise<unknown>;
              if (!methods.includes(String(name))) return call;
              return async (...args: unknown[]) => {
                const read = await call.apply(delegate, args);
                if (!done) {
                  done = true;
                  await hook();
                }
                return read;
              };
            },
          });
        },
      });
    vi.spyOn(prisma, '$transaction').mockImplementation(((work: unknown, options: unknown) =>
      real(typeof work === 'function' ? (tx: Tx) => (work as (tx: Tx) => Promise<unknown>)(wrap(tx)) : work, options)) as never);
    return () => done;
  }

  it('an escrow closed by another writer between the release’s read and its write is not released: the write is conditional', async () => {
    const o = await one('closed-meanwhile');
    await handOver(o, DUE);
    const happened = afterTheRead('orderEscrow', ['findUnique'], () => prisma.$executeRaw`UPDATE "OrderEscrow" SET "closedAt" = now(), "closedAs" = 'REFUNDED' WHERE "orderId" = ${o.id}::uuid`);
    await release.releaseDue();
    expect(happened()).toBe(true);
    expect(await releasesOf(o.id)).toEqual([]);
    expect(await journal(o.id)).toBe(0);
    expect(await escrowOf(o.id)).toMatchObject({ closedAs: 'REFUNDED' });
    expect(await held(o)).toBe(15_690);
    // Put back as it was: nothing closed it in the ledger.
    await prisma.orderEscrow.update({ where: { orderId: o.id }, data: { closedAt: null, closedAs: null } });
  });

  it('AC 3: a dispute open, answered or escalated at the release time: nothing; settled without a refund, the next run releases', async () => {
    const [open, answered, escalatedOne] = (await paid([['ac3-open'], ['ac3-answered'], ['ac3-escalated']])) as [Order, Order, Order];
    await disputed(open);
    const second = await disputed(answered);
    await prisma.dispute.update({ where: { id: second }, data: { status: 'SHOP_ANSWERED', shopAnsweredAt: new Date() } });
    const third = await disputed(escalatedOne);
    await escalated(third);
    for (const o of [open, answered, escalatedOne]) await handOver(o, DUE);
    await release.releaseDue();
    for (const o of [open, answered, escalatedOne]) await kept(o);

    const owner = await admin('ac3');
    await resolve(open);
    await resolve(answered);
    await decide(owner.id, third, 'NO_REFUND');
    await release.releaseDue();
    for (const o of [open, answered, escalatedOne]) await releasedOnce(o, 15_690, 1_690, 14_000);
  });

  it('AC 3: a « pas reçu » opened before the handover and still open after it freezes as any other', async () => {
    const o = await one('ac3-before');
    await readySince4Days(o);
    await http().post(`/v1/orders/${o.ref}/dispute`).set('Cookie', o.reader.cookie).send({ reason: 'NOT_HANDED_OVER', text: TEXT }).expect(201);
    await handOver(o, DUE);
    await release.releaseDue();
    await kept(o);
    await resolve(o);
    await release.releaseDue();
    await releasedOnce(o, 15_690, 1_690, 14_000);
  });

  it('AC 4: a refund agreed by the shop or decided by the owner, before or after the handover, not booked: nothing, at any run', async () => {
    const [before, after, decided] = (await paid([['ac4-before'], ['ac4-after'], ['ac4-decided']])) as [Order, Order, Order];
    await readySince4Days(before);
    await http().post(`/v1/orders/${before.ref}/dispute`).set('Cookie', before.reader.cookie).send({ reason: 'NOT_HANDED_OVER', text: TEXT }).expect(201);
    await shopRefunds(before);
    await disputed(after);
    await shopRefunds(after);
    const third = await disputed(decided);
    await escalated(third);
    await decide((await admin('ac4')).id, third, 'REFUND_ALL');
    for (const o of [before, after, decided]) await handOver(o, DUE);
    for (let run = 0; run < 3; run++) await release.releaseDue();
    for (const o of [before, after, decided]) await kept(o);
    expect(codes()).toEqual([]);
  });

  it('AC 4: once 4 000 F of refund is booked (L9, L12), the rest is released: L11 and L13', async () => {
    const [n1, n2] = (await paid([['ac4-n1', N1], ['ac4-n2', N2]])) as [Order, Order];
    for (const o of [n1, n2]) {
      await disputed(o);
      await shopRefunds(o);
      await handOver(o, DUE);
    }
    await release.releaseDue();
    await kept(n1);
    await kept(n2);

    await bookRefund(n1, 4_520);
    await bookRefund(n2, 4_260);
    await release.releaseDue();
    await releasedOnce(n1, 11_170, 1_170, 10_000);
    await releasedOnce(n2, 10_585, 1_170, 9_415);
  });

  it('the disputes are read before their refunds: an owner’s decision committing between the two reads holds the money', async () => {
    const o = await one('between');
    const disputeId = await disputed(o);
    await escalated(disputeId);
    await handOver(o, DUE);
    const owner = await admin('between');
    const happened = afterTheRead('dispute', ['count', 'findMany'], () => decide(owner.id, disputeId, 'REFUND_ALL'));
    await release.releaseDue();
    expect(happened()).toBe(true);
    expect((await prisma.dispute.findUniqueOrThrow({ where: { id: disputeId } })).status).toBe('DECIDED');
    await kept(o);
  });

  it('AC 5: a dispute opened at 24 h 00 exactly, while the job runs, is accepted and the order is not released', async () => {
    const o = await one('ac5-exact');
    const handedOverAt = await handOver(o, 24 * HOUR);
    const opening = new Date(handedOverAt.getTime() + 24 * HOUR);
    await release.releaseDue();
    await kept(o);
    await app.get(DisputesService).open(o.reader.id, o.ref, { reason: 'MISSING_BOOK', text: TEXT }, opening);
    await handOver(o, DUE);
    await release.releaseDue();
    await kept(o);
  });

  it('AC 5: an opening not committed yet: the release waits for it, then sees the dispute', async () => {
    const o = await one('ac5-opening');
    const handedOverAt = await handOver(o, DUE);
    const inside = gate();
    const go = gate();
    const real = audit.record.bind(audit);
    vi.spyOn(audit, 'record').mockImplementation(async (tx, line) => {
      if (line.action === 'DISPUTE_OPENED' && line.subjectId === o.id) {
        inside.open();
        await go.promise;
      }
      return real(tx, line);
    });
    // Its call started within the window, and it queued ever since.
    const opened = app.get(DisputesService).open(o.reader.id, o.ref, { reason: 'MISSING_BOOK', text: TEXT }, new Date(handedOverAt.getTime() + HOUR));
    await inside.promise;
    let done = false;
    const running = release.releaseDue().finally(() => (done = true));
    await wait(500);
    expect(done, 'the release waits for the opening').toBe(false);
    go.open();
    await opened;
    await running;
    await kept(o);
    expect(await prisma.dispute.count({ where: { orderId: o.id, status: 'OPEN' } })).toBe(1);
  });

  it('AC 5: a release not committed yet: the opening waits for it, then is refused, its 24 h over', async () => {
    const o = await one('ac5-release');
    await handOver(o, 24 * HOUR + 5 * MINUTE);
    const inside = gate();
    const go = gate();
    const real = audit.record.bind(audit);
    vi.spyOn(audit, 'record').mockImplementation(async (tx, line) => {
      if (line.action === 'ESCROW_RELEASED' && line.subjectId === o.id) {
        inside.open();
        await go.promise;
      }
      return real(tx, line);
    });
    const running = release.releaseDue();
    await inside.promise;
    let done = false;
    const refused = http()
      .post(`/v1/orders/${o.ref}/dispute`)
      .set('Cookie', o.reader.cookie)
      .send({ reason: 'MISSING_BOOK', text: TEXT })
      .then((res) => res)
      .finally(() => (done = true));
    await wait(500);
    expect(done, 'the opening waits for the release').toBe(false);
    go.open();
    await running;
    const res = await refused;
    expect([res.status, res.body.error?.code]).toEqual([409, 'DISPUTE_WINDOW_CLOSED']);
    expect(await prisma.dispute.count({ where: { orderId: o.id } })).toBe(0);
    await releasedOnce(o, 15_690, 1_690, 14_000);
  });

  /** The API's clock alone, `ms` away from the database's. */
  function apiClock(ms: number) {
    const real = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(real + ms));
  }

  it.each([['ahead', 3 * MINUTE], ['behind', -3 * MINUTE]])('AC 6: with the API’s clock 3 minutes %s, the release keeps the database’s: 24 h 04 no, 24 h 05 yes', async (_, skew) => {
    const o = await one(`ac6-${skew > 0 ? 'ahead' : 'behind'}`);
    await handOver(o, 24 * HOUR + 4 * MINUTE);
    apiClock(skew);
    await release.releaseDue();
    vi.useRealTimers();
    await kept(o);
    await handOver(o, 24 * HOUR + 5 * MINUTE);
    apiClock(skew);
    await release.releaseDue();
    vi.useRealTimers();
    await releasedOnce(o, 15_690, 1_690, 14_000);
  });

  it('AC 6: with the API 3 minutes behind, a dispute it accepts at 24 h 02 of the database still finds its money', async () => {
    const o = await one('ac6-dispute');
    const handedOverAt = await handOver(o, 24 * HOUR + 2 * MINUTE);
    await release.releaseDue();
    // The API's clock says 23 h 59 since the handover: accepted.
    await app.get(DisputesService).open(o.reader.id, o.ref, { reason: 'MISSING_BOOK', text: TEXT }, new Date(handedOverAt.getTime() + 24 * HOUR - MINUTE));
    await handOver(o, DUE);
    await release.releaseDue();
    await kept(o);
  });

  it('AC 7: the shop suspended, or its owner’s or the reader’s account deleted after the handover: released as usual', async () => {
    const [suspended, ownerGone, readerGone] = (await paid([['ac7-suspended'], ['ac7-owner'], ['ac7-reader']])) as [Order, Order, Order];
    for (const o of [suspended, ownerGone, readerGone]) await handOver(o, DUE);
    await prisma.store.update({ where: { id: suspended.storeId }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
    for (const account of [ownerGone.owner, readerGone.reader]) {
      await http().delete('/v1/me').set('Cookie', account.cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(204);
      deleted.push(account.id);
    }
    await release.releaseDue();
    for (const o of [suspended, ownerGone, readerGone]) await releasedOnce(o, 15_690, 1_690, 14_000);
  });

  /** `count` orders whose money is held and stays held, their escrows older than any other: half disputed, half not handed over. */
  async function frozen(count: number, of: Order) {
    const model = await prisma.order.findUniqueOrThrow({ where: { id: of.id } });
    const ids = Array.from({ length: count }, () => randomUUID());
    const long = new Date(Date.now() - 2 * DAY);
    await prisma.order.createMany({
      data: ids.map((id, i) => ({
        id,
        ref: `BNH-9999-${String(i).padStart(4, '0')}`,
        buyerId: model.buyerId,
        storeId: model.storeId,
        mode: model.mode,
        booksXaf: model.booksXaf,
        totalXaf: model.totalXaf,
        deliveryFeeXaf: model.deliveryFeeXaf,
        commissionRateBps: model.commissionRateBps,
        providerFeeBps: model.providerFeeBps,
        buyerShareBps: model.buyerShareBps,
        buyerFeeXaf: model.buyerFeeXaf,
        shopFeeXaf: model.shopFeeXaf,
        holdExpiresAt: long,
        idempotencyKey: randomUUID(),
        status: i % 2 ? 'PAID' : 'HANDED_OVER',
        handedOverAt: i % 2 ? null : long,
      })),
    });
    await prisma.dispute.createMany({ data: ids.filter((_, i) => i % 2 === 0).map((orderId) => ({ orderId, openedById: model.buyerId, reason: 'MISSING_BOOK' as const, itemIds: [randomUUID()] })) });
    const intents = ids.map((orderId) => ({ id: randomUUID(), orderId }));
    await prisma.paymentIntent.createMany({ data: intents.map(({ id, orderId }) => ({ id, orderId, purpose: 'COLLECTION' as const, amountXaf: model.totalXaf, operator: 'MTN' as const, msisdn: PAYS, status: 'SUCCEEDED' as const })) });
    const operations = intents.map((intent) => ({ id: randomUUID(), intentId: intent.id, orderId: intent.orderId }));
    await prisma.providerOperation.createMany({
      data: operations.map(({ id, intentId }) => ({ id, intentId, kind: 'COLLECT' as const, state: 'SUCCEEDED' as const, idoper: `SIM-frozen-${id}`, settledAt: long, orderOutcome: 'PAID' as const })),
    });
    await prisma.orderEscrow.createMany({ data: operations.map(({ id, orderId }) => ({ orderId, storeId: model.storeId, operationId: id, heldAt: long })) });
    return async () => {
      await prisma.orderEscrow.deleteMany({ where: { orderId: { in: ids } } });
      await prisma.providerOperation.deleteMany({ where: { intent: { orderId: { in: ids } } } });
      await prisma.paymentIntent.deleteMany({ where: { orderId: { in: ids } } });
      await prisma.dispute.deleteMany({ where: { orderId: { in: ids } } });
      await prisma.order.deleteMany({ where: { id: { in: ids } } });
    };
  }

  it('AC 9: 500 frozen orders older than a releasable one: one run releases it', async () => {
    const o = await one('ac9');
    await handOver(o, DUE);
    const forget = await frozen(500, o);
    try {
      expect(await release.releaseDue()).toBe(1);
      expect(await releasesOf(o.id)).toEqual([entry(o, 15_690, 1_690, 14_000)]);
      expect(codes()).toEqual([]);
    } finally {
      await forget();
    }
  }, 60_000);

  it('AC 10: a held amount that is not the expected one, above or below: not released, the owner told once per run, the next orders released', async () => {
    const [more, less, right] = (await paid([['ac10-more'], ['ac10-less'], ['ac10-right']])) as [Order, Order, Order];
    // What the order says moved after the payment: 500 F more expected than held, then 500 F less.
    await prisma.order.update({ where: { id: more.id }, data: { deliveryFeeXaf: 1_500, totalXaf: 16_190 } });
    await prisma.order.update({ where: { id: less.id }, data: { deliveryFeeXaf: 500, totalXaf: 15_190 } });
    for (const o of [more, less, right]) await handOver(o, DUE);
    await release.releaseDue();
    await releasedOnce(right, 15_690, 1_690, 14_000);
    await kept(more, 15_690);
    await kept(less, 15_690);
    expect(codes()).toEqual(['ESCROW_MISMATCH']);
    expect(captured.mock.calls[0]![1]).toMatchObject({ source: 'payment', operationId: (await escrowOf(more.id)).operationId });
    await release.releaseDue();
    expect(codes()).toEqual(['ESCROW_MISMATCH', 'ESCROW_MISMATCH']);
    // Put right, they are released.
    for (const o of [more, less]) await prisma.order.update({ where: { id: o.id }, data: { deliveryFeeXaf: 1_000, totalXaf: 15_690 } });
    await release.releaseDue();
    for (const o of [more, less]) await releasedOnce(o, 15_690, 1_690, 14_000);
  });

  it('AC 10: one order that fails is reported and does not stop the others; nothing of it is kept', async () => {
    const [broken, fine] = (await paid([['ac10-broken'], ['ac10-fine']])) as [Order, Order];
    for (const o of [broken, fine]) await handOver(o, DUE);
    const real = ledger.post.bind(ledger);
    const spy = vi.spyOn(ledger, 'post').mockImplementation(async (tx, posting) => {
      if (posting.origin.id === broken.id) throw new Error('the ledger refused it');
      return real(tx, posting);
    });
    await release.releaseDue();
    await kept(broken);
    await releasedOnce(fine, 15_690, 1_690, 14_000);
    expect(codes()).toEqual(['ESCROW_RELEASE_FAILED']);
    spy.mockRestore();
    await release.releaseDue();
    await releasedOnce(broken, 15_690, 1_690, 14_000);
  });
});
