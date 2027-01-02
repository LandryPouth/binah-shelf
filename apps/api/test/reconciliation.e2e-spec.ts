import { randomUUID } from 'node:crypto';
import { Logger, type INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { onTestFinished, type MockInstance, vi } from 'vitest';
import { configureApp } from '../src/app.setup.js';
import { mailRetry } from '../src/common/mail/deliver-later.js';
import { MailSender } from '../src/common/mail/mail-sender.js';
import { ErrorReporter } from '../src/common/reporting/error-reporter.js';
import { credit, debit, Ledger, type LedgerLine } from '../src/ledger/public/index.js';
import { OrderPayments } from '../src/orders/public/index.js';
import { DisbursementJob, OwnerEntries, PAYMENT_PROVIDER, type PaymentProvider, PaymentPoller, ProviderUnreachable, Reconciliation, RECONCILIATION_JOB, ReconciliationJob, RefundSweeps } from '../src/payments/public/index.js';
import { Pricing } from '../src/pricing/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';
import { forgetRefunds } from './fixtures/ledger-world.js';
import { FakeMailSender } from './identity/account-email-helpers.js';

/*
 * The night's comparison with MMGate's balance (story 08-09), on a real ledger: payments received
 * through « Payer » and the job, disbursements written as the sender leaves them, and MMGate's
 * balance faked at the adapter's door. Never the real MMGate.
 */

// Every order here signs in its own reader and shop: a fast machine passes 120 requests a minute, and the global throttler would answer 429.
const throttleLimit = process.env.THROTTLE_LIMIT;
process.env.THROTTLE_LIMIT = '1000000';
const { AppModule } = await import('../src/app.module.js');
if (throttleLimit === undefined) delete process.env.THROTTLE_LIMIT;
else process.env.THROTTLE_LIMIT = throttleLimit;

const PREFIX = 'reconciliation-e2e-';
/** The simulated provider pays a number ending in 0. */
const PAYS = '671731450';
/** 10 % + 3 % on the reader: an order of 13 000 F of books and 1 000 F of delivery is 15 690 F. */
const N1 = { commissionRateBps: 1000, providerFeeBps: 300, buyerShareBps: 10_000 };
const L1 = 15_690;

type Line = LedgerLine;

describe('the comparison of the ledger with MMGate (story 08-09)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let reconciliation: Reconciliation;
  let job: ReconciliationJob;
  let ledger: Ledger;
  let poller: PaymentPoller;
  let provider: PaymentProvider;
  let balance: MockInstance<PaymentProvider['balance']>;
  const captured = vi.fn();
  const mails = new FakeMailSender();
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  let adminEmail = '';
  let adminId = '';
  /** An order and its shop nothing else uses: a line of the ledger must name real ones. */
  let spare: { id: string; storeId: string };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ErrorReporter)
      .useValue({ capture: captured })
      .overrideProvider(MailSender)
      .useValue(mails)
      .overrideProvider(Pricing)
      .useValue({ current: async () => N1 })
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    reconciliation = app.get(Reconciliation);
    job = app.get(ReconciliationJob);
    ledger = app.get(Ledger);
    poller = app.get(PaymentPoller);
    provider = app.get<PaymentProvider>(PAYMENT_PROVIDER);
    reconciliation.pauses.nightMs = 0;
    reconciliation.pauses.byHandMs = 0;
    const admin = await world.reader('admin');
    adminId = admin.id;
    await prisma.user.update({ where: { id: admin.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
    adminEmail = (await prisma.user.findUniqueOrThrow({ where: { id: admin.id } })).email;
    spare = await order('spare');
  });

  /** The money tables are this file's own database: everything goes, the ledger's triggers off for it. */
  async function wipe() {
    await prisma.reconciliationRun.deleteMany();
    await forgetRefunds(prisma, (await prisma.refund.findMany({ select: { orderId: true } })).map((row) => row.orderId));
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
    await prisma.auditEntry.deleteMany({ where: { subjectType: 'ReconciliationRun' } });
  }

  beforeEach(async () => {
    await wipe();
    mails.sent.length = 0;
    mails.failing = false;
    captured.mockReset();
    answers(0);
  });

  afterEach(async () => {
    await app.get(OrderPayments).settled();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await wipe();
    await world.cleanUp();
    await app.close();
  });

  /** MMGate says `solde` from now on. */
  function answers(solde: number) {
    balance = vi.spyOn(provider, 'balance').mockReset().mockImplementation(async () => ({ kind: 'solde', amount: solde }));
  }

  /** The provider named as the real one is, for the run: the simulated balance is never the night's. */
  async function asReal<T>(run: () => Promise<T>): Promise<T> {
    const named = provider as { name: string };
    const was = named.name;
    named.name = 'mmgate';
    try {
      return await run();
    } finally {
      named.name = was;
    }
  }

  /** `hour`:`minute` in Douala, `day` days after a Tuesday far ahead. */
  const at = (hour: number, day = 0, minute = 0) => () => new Date(Date.UTC(2027, 2, 2 + day, hour - 1, minute));
  const night = (hour = 2, day = 0, minute = 0) => asReal(() => reconciliation.night(at(hour, day, minute)));

  const runs = () => prisma.reconciliationRun.findMany({ orderBy: [{ day: 'asc' }, { createdAt: 'asc' }] });
  const lastRun = async () => (await runs()).at(-1)!;
  const journal = () => prisma.auditEntry.findMany({ where: { subjectType: 'ReconciliationRun', action: 'RECONCILIATION_DRIFT' } });
  const codes = () => captured.mock.calls.map(([, context]) => (context as { errorCode: string }).errorCode);
  /** The emails to this file's admin, once those under way have left. */
  async function told() {
    await new Promise((resolve) => setTimeout(resolve, 100));
    return mails.to(adminEmail);
  }

  /** An order of 15 690 F awaiting payment at its own shop. */
  async function order(label: string) {
    const owner = await world.reader(`owner-${label}`);
    await prisma.user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() } });
    const store = await world.shop(`Boutique ${label}`);
    await prisma.store.update({ where: { id: store.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id } });
    const reader = await world.reader(label);
    const copy = await world.copy(store.id, 1, 13_000);
    await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    const { body } = await world.orderPickup(reader.cookie).expect(201);
    const row = await prisma.order.findUniqueOrThrow({ where: { ref: body.ref }, select: { id: true, buyerFeeXaf: true } });
    await prisma.order.update({ where: { id: row.id }, data: { deliveryFeeXaf: 1_000, totalXaf: 14_000 + row.buyerFeeXaf } });
    return { id: row.id, ref: body.ref as string, storeId: store.id, reader };
  }
  type Order = Awaited<ReturnType<typeof order>>;
  const asks = (o: Order) => http().post(`/v1/orders/${o.ref}/payments`).set('Cookie', o.reader.cookie).send({ operator: 'MTN', msisdn: PAYS }).expect(202);
  const settle = async () => {
    await poller.poll(() => new Date(Date.now() + 6_000));
    await poller.poll(() => new Date(Date.now() + 12_000));
  };
  /** One payment received and held: the operation and its order. */
  async function received(label = 'paid') {
    const o = await order(label);
    await asks(o);
    await settle();
    const operation = await prisma.providerOperation.findFirstOrThrow({ where: { intent: { orderId: o.id } }, include: { intent: true } });
    expect(operation.state).toBe('SUCCEEDED');
    return { ...o, operationId: operation.id };
  }

  const post = (origin: { kind: 'COLLECTION' | 'ESCROW_RELEASE' | 'PAYOUT_QUEUED' | 'PAYOUT_SETTLED'; id: string }, lines: Line[]) =>
    prisma.$transaction((tx) => ledger.post(tx, { origin, lines }), { isolationLevel: 'ReadCommitted' });
  /** Money that reached our count with no payment behind it, as a wrong entry would. */
  const cashIn = (amountXaf: number, orderId: string = spare.id) =>
    post({ kind: 'COLLECTION', id: randomUUID() }, [debit('PROVIDER_CASH', amountXaf), credit('SUSPENSE', amountXaf, { orderId })]);
  /** Removes one entry, which only a test database's owner can do. */
  async function unbook(originId: string) {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('ALTER TABLE "LedgerEntry" DISABLE TRIGGER USER');
      await tx.$executeRawUnsafe('ALTER TABLE "LedgerTransaction" DISABLE TRIGGER USER');
      await tx.ledgerEntry.deleteMany({ where: { transaction: { originId } } });
      await tx.ledgerTransaction.deleteMany({ where: { originId } });
      await tx.$executeRawUnsafe('ALTER TABLE "LedgerEntry" ENABLE TRIGGER USER');
      await tx.$executeRawUnsafe('ALTER TABLE "LedgerTransaction" ENABLE TRIGGER USER');
    });
  }

  /** A disbursement as the sender leaves it: its pieces `[amount, state]`, never sent anywhere. */
  async function disbursement(status: 'IN_PROGRESS' | 'SUCCEEDED' | 'FAILED', amountXaf: number, pieces: [number, 'ACCEPTED' | 'SUCCEEDED' | 'CANCELLED'][]) {
    const { id } = await prisma.disbursement.create({
      data: {
        kind: 'SHOP',
        originId: randomUUID(),
        operator: 'MTN',
        msisdn: PAYS,
        amountXaf,
        status,
        ...(status === 'IN_PROGRESS' ? {} : { settledAt: new Date() }),
        ...(status === 'FAILED' ? { reason: 'REFUSED' } : {}),
        nextStepAt: new Date('2099-01-01'),
        triesFrom: new Date(),
      },
    });
    // One at a time, the ended ones first: only one piece of a disbursement is ever open.
    for (const [piece, state] of pieces) {
      await prisma.providerOperation.create({
        data: { kind: 'DISBURSE', disbursementId: id, amountXaf: piece, state, idoper: `TEST-${randomUUID()}`, ...(state === 'ACCEPTED' ? {} : { settledAt: new Date() }) },
      });
    }
    return id;
  }
  /** Money the spare shop may be paid: received for its order, then released to it. */
  async function available(amountXaf: number) {
    const of = { orderId: spare.id, storeId: spare.storeId };
    await post({ kind: 'COLLECTION', id: randomUUID() }, [debit('PROVIDER_CASH', amountXaf), credit('ESCROW_HELD', amountXaf, of)]);
    await post({ kind: 'ESCROW_RELEASE', id: spare.id }, [debit('ESCROW_HELD', amountXaf, of), credit('SHOP_AVAILABLE', amountXaf, of)]);
  }
  /** The disbursement `id` of `queuedXaf` as 08-06 books it: queued, then `settledXaf` paid. */
  async function paidOut(id: string, queuedXaf: number, settledXaf: number) {
    const of = { storeId: spare.storeId };
    await post({ kind: 'PAYOUT_QUEUED', id }, [debit('SHOP_AVAILABLE', queuedXaf, of), credit('PAYOUT_IN_FLIGHT', queuedXaf, of)]);
    await post({ kind: 'PAYOUT_SETTLED', id }, [debit('PAYOUT_IN_FLIGHT', settledXaf, of), credit('PROVIDER_CASH', settledXaf)]);
  }

  describe('a night that adds up', () => {
    it('keeps one MATCH run and tells nobody (AC 1)', async () => {
      await received();
      answers(L1);
      expect(await night()).toBe('done');
      expect(await runs()).toEqual([
        expect.objectContaining({
          kind: 'NIGHTLY',
          verdict: 'MATCH',
          failure: null,
          attempts: 1,
          soldeXaf: 15_690n,
          cashXaf: 15_690n,
          differenceXaf: 0n,
          paidNotBookedXaf: 0n,
          inFlightOutXaf: 0n,
          inFlightInXaf: 0n,
          // 3 % of the payment, rounded up.
          feeMaxXaf: 471n,
          gapCount: 0,
          toldAt: null,
        }),
      ]);
      expect(await told()).toEqual([]);
      expect(await journal()).toEqual([]);
      expect(codes()).toEqual([]);
      // The night has its verdict: nothing is asked again.
      expect(await night(3)).toBe('already');
      expect(balance).toHaveBeenCalledTimes(1);
      expect(await runs()).toHaveLength(1);
    });

    it('reads a balance with decimals rounded down, and says what it left out (AC 3)', async () => {
      await received();
      const log = vi.spyOn(Logger.prototype, 'log');
      answers(15_376.9);
      await night();
      expect(await lastRun()).toMatchObject({ soldeXaf: 15_376n, differenceXaf: -314n, verdict: 'FEES' });
      expect(log.mock.calls.flat().some((line) => String(line).includes('0.90 F left out'))).toBe(true);
    });

    it.each([
      ['fees only, up to the limit', 15_219, 'FEES'],
      ['one franc past the limit', 15_218, 'DRIFT'],
    ] as const)('%s (AC 3)', async (_, solde, verdict) => {
      await received();
      answers(solde);
      await night();
      expect(await lastRun()).toMatchObject({ verdict });
    });

    it('allows money under way out, and money paid but not yet written (AC 3)', async () => {
      await received();
      // 14 000 asked to leave: MMGate may already have taken it.
      await disbursement('IN_PROGRESS', 14_000, [[14_000, 'ACCEPTED']]);
      answers(L1 - 14_000);
      await night();
      expect(await lastRun()).toMatchObject({ verdict: 'IN_FLIGHT', differenceXaf: -14_000n, inFlightOutXaf: 14_000n, paidNotBookedXaf: 0n });

      // 5 000 of 9 999 paid, not yet in the ledger; the rest still under way.
      await wipe();
      await received('paid-2');
      await disbursement('IN_PROGRESS', 9_999, [[5_000, 'SUCCEEDED'], [4_999, 'ACCEPTED']]);
      answers(L1 - 9_999);
      await night();
      expect(await lastRun()).toMatchObject({ verdict: 'IN_FLIGHT', paidNotBookedXaf: 5_000n, inFlightOutXaf: 4_999n, differenceXaf: -4_999n });
    });

    it('stops explaining a difference with a payout under way for 48 hours (review 1)', async () => {
      await received();
      const id = await disbursement('IN_PROGRESS', 14_000, [[14_000, 'ACCEPTED']]);
      await prisma.providerOperation.updateMany({ where: { disbursementId: id }, data: { state: 'UNKNOWN', createdAt: new Date(Date.now() - 47 * 3_600_000) } });
      answers(L1 - 14_000);
      await night();
      expect(await lastRun()).toMatchObject({ verdict: 'IN_FLIGHT', inFlightOutXaf: 14_000n });
      await prisma.providerOperation.updateMany({ where: { disbursementId: id }, data: { createdAt: new Date(Date.now() - 49 * 3_600_000) } });
      await night(2, 1);
      expect(await lastRun()).toMatchObject({ verdict: 'DRIFT', inFlightOutXaf: 0n });
      expect(await told()).toHaveLength(1);
    });

    it.each([
      [
        'fr',
        'Dans le grand livre : 15 690 F, dont 5 000 F déjà partis, pas encore écrits.',
        'Jusqu’à 4 999 F de cet écart peuvent venir d’envois en cours, que MMGate a peut-être déjà payés : ne les comptez ni en frais ni en retrait.',
      ],
      [
        'en',
        'In the ledger: 15,690 FCFA, of which 5,000 FCFA already gone, not written yet.',
        'Up to 4,999 FCFA of this gap may come from sendings under way, which MMGate may already have paid: do not record it as a fee or a withdrawal.',
      ],
    ] as const)('writes the ledger’s cash as « Argent » does, and names the money under way (review 4, %s)', async (locale, ledgerLine, underWay) => {
      await received();
      await disbursement('IN_PROGRESS', 9_999, [[5_000, 'SUCCEEDED'], [4_999, 'ACCEPTED']]);
      await prisma.user.updateMany({ where: { email: adminEmail }, data: { locale } });
      onTestFinished(async () => {
        await prisma.user.updateMany({ where: { email: adminEmail }, data: { locale: null } });
      });
      answers(3_000);
      await night();
      expect(await lastRun()).toMatchObject({ verdict: 'DRIFT', cashXaf: 15_690n, paidNotBookedXaf: 5_000n, inFlightOutXaf: 4_999n });
      const [mail] = await told();
      const text = mail!.text.replace(/[\u00a0\u202f]/g, ' ');
      expect(text).toContain(ledgerLine);
      expect(text).toContain(underWay);
    });

    it('names a payment under way a surplus may hold, in the email (review 4)', async () => {
      await received();
      await asks(await order('waiting'));
      answers(L1 * 3);
      await night();
      expect(await lastRun()).toMatchObject({ verdict: 'DRIFT', inFlightInXaf: 15_690n });
      const [mail] = await told();
      const text = mail!.text.replace(/[\u00a0\u202f]/g, ' ');
      expect(text).toContain('Dans le grand livre : 15 690 F.');
      expect(text).toContain('Jusqu’à 15 690 F de cet écart peuvent venir de paiements en cours, que MMGate a peut-être déjà reçus.');
    });

    it('allows money under way in, for 48 hours and no more (AC 3)', async () => {
      await received();
      const waiting = await order('waiting');
      await asks(waiting);
      answers(L1 * 2);
      await night();
      expect(await lastRun()).toMatchObject({ verdict: 'IN_FLIGHT', inFlightInXaf: 15_690n });

      await prisma.providerOperation.updateMany({ where: { intent: { orderId: waiting.id } }, data: { createdAt: new Date(Date.now() - 49 * 3_600_000) } });
      await night(2, 1);
      const run = await lastRun();
      expect(run).toMatchObject({ verdict: 'DRIFT', inFlightInXaf: 0n });
      // Listed as old, which is not a hole in the entries.
      expect(run.gaps).toMatchObject({ old: { count: 1 } });
      expect(run.gapCount).toBe(0);
    });
  });

  describe('the margin for fees not recorded (review 1)', () => {
    /** The day in Douala, `ago` days before today, by the database's clock as near as the tests'. */
    const dayAgo = (ago: number) => new Date(Date.now() + 3_600_000 - ago * 86_400_000).toISOString().slice(0, 10);
    const settledAt = (operationId: string, at: string) => prisma.providerOperation.update({ where: { id: operationId }, data: { settledAt: new Date(at) } });
    /** The owner records MMGate's fee of the days `from` to `to`, through 08-16's own service. */
    async function fee(amountXaf: number, from: string, to = from) {
      const id = randomUUID();
      const done = await app.get(OwnerEntries).record(adminId, { id, kind: 'FEE', amountXaf, period: { from, to }, reason: 'Frais lus chez MMGate', confirmed: true });
      expect(done).toEqual({ outcome: 'recorded' });
      return id;
    }
    const verdictWith = async (solde: number, day: number) => {
      answers(solde);
      await night(2, day);
      return (await lastRun()).verdict;
    };

    it('leaves out a success whose day has its fee recorded, by the day in Douala', async () => {
      const paid = await received();
      // 23:30 UTC is already the next day in Douala: the fee of that day covers it.
      await settledAt(paid.operationId, `${dayAgo(3)}T23:30:00.000Z`);
      await fee(314, dayAgo(2));
      expect(await verdictWith(L1 - 314, 0)).toBe('MATCH');
      expect(await lastRun()).toMatchObject({ cashXaf: 15_376n, feeMaxXaf: 1n });
      // A loss the margin of 471 F used to hide.
      expect(await verdictWith(L1 - 314 - 100, 1)).toBe('DRIFT');
    });

    it('takes the day of an undone fee back into the margin', async () => {
      const paid = await received();
      await settledAt(paid.operationId, `${dayAgo(3)}T10:00:00.000Z`);
      const id = await fee(314, dayAgo(3));
      expect(await app.get(OwnerEntries).undo(adminId, id, { id: randomUUID(), reason: 'Mauvais montant saisi' })).toBe('recorded');
      expect(await verdictWith(L1 - 471, 0)).toBe('FEES');
      expect(await lastRun()).toMatchObject({ cashXaf: 15_690n, feeMaxXaf: 471n });
    });

    it('keeps a day in a hole between two recorded fees in the margin', async () => {
      const paid = await received();
      await settledAt(paid.operationId, `${dayAgo(4)}T10:00:00.000Z`);
      await fee(10, dayAgo(6), dayAgo(5));
      await fee(10, dayAgo(3), dayAgo(2));
      // 471 for the success in the hole, and 1 F of rounding for each of the two fees.
      expect(await verdictWith(L1 - 20 - 473, 0)).toBe('FEES');
      expect(await lastRun()).toMatchObject({ feeMaxXaf: 473n });
      expect(await verdictWith(L1 - 20 - 474, 1)).toBe('DRIFT');
    });

    it('allows the fee of a payout under way', async () => {
      await received();
      await disbursement('IN_PROGRESS', 14_000, [[14_000, 'ACCEPTED']]);
      // 420 for the payout under way (3 %), 471 for the payment received.
      expect(await verdictWith(L1 - 14_000 - 891, 0)).toBe('FEES');
      expect(await lastRun()).toMatchObject({ inFlightOutXaf: 14_000n, feeMaxXaf: 891n });
      expect(await verdictWith(L1 - 14_000 - 892, 1)).toBe('DRIFT');
    });

    it('adds no fee for a payout under way past 48 hours (review 2)', async () => {
      await received();
      const id = await disbursement('IN_PROGRESS', 14_000, [[14_000, 'ACCEPTED']]);
      await prisma.providerOperation.updateMany({ where: { disbursementId: id }, data: { state: 'UNKNOWN', createdAt: new Date(Date.now() - 49 * 3_600_000) } });
      // 471 for the payment received, nothing for the payout.
      expect(await verdictWith(L1 - 471, 0)).toBe('FEES');
      expect(await lastRun()).toMatchObject({ feeMaxXaf: 471n });
      expect(await verdictWith(L1 - 472, 1)).toBe('DRIFT');
    });

    it('never reads a franc of rounding a recorded fee as a difference', async () => {
      const paid = await received();
      await settledAt(paid.operationId, `${dayAgo(3)}T10:00:00.000Z`);
      await fee(314, dayAgo(3));
      for (const [day, solde] of [L1 - 314 - 0.4, L1 - 314 - 1, L1 - 314 + 1].entries()) expect(await verdictWith(solde, day)).toBe('MATCH');
      expect(await verdictWith(L1 - 314 - 2, 3)).toBe('DRIFT');
      expect(await verdictWith(L1 - 314 + 2, 4)).toBe('DRIFT');
    });
  });

  describe('a difference nothing explains', () => {
    it('tells each admin once: email, report, journal (AC 2)', async () => {
      await received();
      answers(13_690);
      expect(await night()).toBe('done');
      expect(await lastRun()).toMatchObject({ verdict: 'DRIFT', differenceXaf: -2_000n, toldAt: expect.any(Date) });
      const [mail] = await told();
      expect(mail).toBeDefined();
      expect(mail!.subject.replace(/\s/g, ' ')).toContain('2 000');
      expect(mail!.link).toContain('/admin/money');
      expect(codes()).toEqual(['RECONCILIATION_DRIFT']);
      expect(await journal()).toEqual([expect.objectContaining({ after: expect.objectContaining({ verdict: 'DRIFT', differenceXaf: -2_000, soldeXaf: 13_690, cashXaf: 15_690 }) })]);

      // Two more nights of the same: recorded, not said again.
      await night(2, 1);
      await night(2, 2);
      expect(await runs()).toHaveLength(3);
      expect(await told()).toHaveLength(1);
      expect(await journal()).toHaveLength(1);

      // It changed: said again.
      answers(13_689);
      await night(2, 3);
      expect(await told()).toHaveLength(2);
      expect(await journal()).toHaveLength(2);
    });

    it('says it again after seven nights, and at once when it comes back (AC 2)', async () => {
      await received();
      answers(13_690);
      await night();
      await night(2, 6);
      expect(await told()).toHaveLength(1);
      await night(2, 7);
      expect(await told()).toHaveLength(2);
      answers(L1);
      await night(2, 8);
      answers(13_690);
      await night(2, 9);
      expect(await told()).toHaveLength(3);
    });

    /** The owner's « Comparer maintenant » while MMGate says `solde`: the row's id. */
    async function compareByHand(solde: number) {
      answers(solde);
      const made = await reconciliation.byHand();
      if (!('id' in made)) throw new Error('the comparison by hand was refused');
      return made.id;
    }
    /** That comparison as made at `when`: the nights of this file are far ahead of the database's clock. */
    const madeAt = (id: string, when: Date) => prisma.reconciliationRun.update({ where: { id }, data: { createdAt: when } });

    it('lets a comparison by hand that adds up end the trouble (review 3)', async () => {
      await received();
      answers(L1 - 2_000);
      await night();
      await madeAt(await compareByHand(L1), at(14)());
      // The same 2 000 F missing again: a new loss, not the one told.
      answers(L1 - 2_000);
      await night(2, 1);
      expect(await told()).toHaveLength(2);
    });

    it('keeps the trouble when no comparison by hand since it was told adds up (review 3)', async () => {
      await received();
      // One that adds up, made before the night was told; one made since that sees the loss.
      const older = await compareByHand(L1);
      await madeAt(older, new Date(Date.now() - 3_600_000));
      const later = await compareByHand(L1 - 2_000);
      await madeAt(older, at(1, 0, 30)());
      await madeAt(later, at(14)());
      answers(L1 - 2_000);
      await night();
      await night(2, 1);
      expect(await told()).toHaveLength(1);
    });

    // The known limit: any night without a `DRIFT` nor a hole ends the trouble.
    it('says a loss again after a night that reads FEES (review 3)', async () => {
      await received();
      answers(L1 - 2_000);
      await night();
      answers(L1 - 314);
      await night(2, 1);
      expect(await lastRun()).toMatchObject({ verdict: 'FEES' });
      answers(L1 - 2_000);
      await night(2, 2);
      expect(await lastRun()).toMatchObject({ verdict: 'DRIFT' });
      expect(await told()).toHaveLength(2);
    });

    it('says a surplus of the owner’s again after a night that reads IN_FLIGHT (review 3)', async () => {
      await received();
      answers(L1 + 2_000);
      await night();
      const waiting = await order('waiting');
      await asks(waiting);
      await night(2, 1);
      expect(await lastRun()).toMatchObject({ verdict: 'IN_FLIGHT' });
      await prisma.providerOperation.updateMany({ where: { intent: { orderId: waiting.id } }, data: { createdAt: new Date(Date.now() - 49 * 3_600_000) } });
      await night(2, 2);
      expect(await lastRun()).toMatchObject({ verdict: 'DRIFT' });
      expect(await told()).toHaveLength(2);
    });

    it('keeps nothing as told when no email leaves, and says it the next night (review 1)', async () => {
      await received();
      answers(13_690);
      const delay = mailRetry.delayMs;
      mailRetry.delayMs = 0;
      try {
        mails.failing = true;
        expect(await night()).toBe('done');
        expect(await lastRun()).toMatchObject({ verdict: 'DRIFT', toldAt: null });
        expect(await journal()).toEqual([]);
        mails.failing = false;
        await night(2, 1);
      } finally {
        mailRetry.delayMs = delay;
      }
      expect(await lastRun()).toMatchObject({ toldAt: expect.any(Date) });
      expect(await told()).toHaveLength(1);
      expect(await journal()).toHaveLength(1);
    });

    /** The day in Douala, `ago` days before today. */
    const past = (ago: number) => new Date(Date.now() + 3_600_000 - ago * 86_400_000).toISOString().slice(0, 10);
    /** A payment received on the day `ago` days ago. */
    async function saleOn(ago: number, label: string) {
      const paid = await received(label);
      await prisma.providerOperation.update({ where: { id: paid.operationId }, data: { settledAt: new Date(`${past(ago)}T10:00:00.000Z`) } });
    }
    /** The owner records MMGate's fee of the days `from` to `to` days ago, through 08-16's own service. */
    async function recordFee(amountXaf: number, from: number, to = from) {
      const done = await app.get(OwnerEntries).record(adminId, { id: randomUUID(), kind: 'FEE', amountXaf, period: { from: past(from), to: past(to) }, reason: 'Frais lus chez MMGate', confirmed: true });
      expect(done).toEqual({ outcome: 'recorded' });
    }
    /** The night `day` compares `solde`: whether the owner is told of it. */
    const toldOf = async (solde: number, day: number) => {
      answers(solde);
      expect(await night(2, day)).toBe('done');
      const run = await lastRun();
      expect(run.verdict).toBe('DRIFT');
      return run.toldAt !== null;
    };

    it('says a new loss at once after the fees were recorded (review 2)', async () => {
      for (const i of [0, 1, 2, 3]) await saleOn(3, `sale-${i}`);
      // 2 000 F lost, and MMGate's 4 x 314 F not recorded yet.
      expect(await toldOf(4 * L1 - 1_256 - 2_000, 0)).toBe(true);
      await recordFee(1_256, 3);
      expect(await toldOf(4 * L1 - 1_256 - 3_000, 1)).toBe(true);
    }, 60_000);

    it('says a new loss at once though money was under way in when last told (review 2)', async () => {
      await received();
      const waiting = await order('waiting');
      await asks(waiting);
      expect(await toldOf(L1 - 2_000, 0)).toBe(true);
      await prisma.providerOperation.updateMany({ where: { intent: { orderId: waiting.id } }, data: { createdAt: new Date(Date.now() - 49 * 3_600_000) } });
      expect(await toldOf(L1 - 12_000, 1)).toBe(true);
    });

    it('says 1 F more once the fee is recorded, and not twice (review 2)', async () => {
      await saleOn(3, 'sale');
      await recordFee(314, 3);
      expect(await toldOf(L1 - 314 - 2_000, 0)).toBe(true);
      expect(await toldOf(L1 - 314 - 2_001, 1)).toBe(true);
      expect(await toldOf(L1 - 314 - 2_001, 2)).toBe(false);
    });

    it('says a loss that shrank below what was surely missing (review 2)', async () => {
      await received();
      expect(await toldOf(L1 - 2_000, 0)).toBe(true);
      // 2 000 less 471 of margin: 1 529 at least was missing.
      expect(await toldOf(L1 - 1_529, 1)).toBe(false);
      expect(await toldOf(L1 - 1_528, 2)).toBe(true);
    });

    it('says a surplus of the owner’s once, and again when it grows (review 2)', async () => {
      await received();
      expect(await toldOf(L1 + 50_000, 0)).toBe(true);
      expect(await toldOf(L1 + 50_000, 1)).toBe(false);
      // A sale since, MMGate's 314 F taken from it.
      await received('paid-2');
      expect(await toldOf(2 * L1 - 314 + 50_000, 2)).toBe(false);
      expect(await toldOf(2 * L1 - 314 + 100_000, 3)).toBe(true);
    });

    it('with a sale a day and fees recorded weekly, says one unchanged loss on nights 0, 4, 11 and 18 only (review 2)', async () => {
      // What MMGate really holds: 5 000 F lost once, then each day a sale less its 314 F of fees.
      let atMmgate = -5_000;
      let unrecorded: number[] = [];
      const nights: number[] = [];
      for (let day = 0; day < 21; day++) {
        await saleOn(30 - day, `day-${day}`);
        atMmgate += L1 - 314;
        unrecorded.push(30 - day);
        if (day % 7 === 4) {
          await recordFee(314 * unrecorded.length, unrecorded[0]!, unrecorded.at(-1)!);
          unrecorded = [];
        }
        if (await toldOf(atMmgate, day)) nights.push(day);
      }
      // The first night; the first recording, which leaves less room for fees; then every seventh night,
      // where the later recordings fall too.
      expect(nights).toEqual([0, 4, 11, 18]);
      expect(await told()).toHaveLength(4);
    }, 240_000);

    it('names no phone number, person nor token (AC 15)', async () => {
      const paid = await received();
      answers(13_690);
      await night();
      const reader = await prisma.user.findUniqueOrThrow({ where: { id: paid.reader.id } });
      const said = JSON.stringify(
        [await runs(), await journal(), await told(), captured.mock.calls.map(([error, context]) => [String(error), context])],
        (_, value) => (typeof value === 'bigint' ? value.toString() : value),
      );
      for (const private_ of [PAYS, PAYS.slice(-6), reader.name, reader.email]) expect(said.replace(adminEmail, '')).not.toContain(private_);
    });

    it('with the simulated provider, records and tells nobody; the job does not even run', async () => {
      await received();
      answers(13_690);
      expect(await job.run()).toEqual({ status: 'skipped' });
      expect(await runs()).toEqual([]);
      await reconciliation.night(at(2));
      expect(await lastRun()).toMatchObject({ verdict: 'DRIFT', toldAt: null });
      expect(await told()).toEqual([]);
      expect(await journal()).toEqual([]);
    });

    it('is set for 02:00 to 08:00 in Douala, each hour, and not started under tests', () => {
      const cron = app.get(SchedulerRegistry).getCronJob(RECONCILIATION_JOB);
      expect(cron.isActive).toBe(false);
      expect(cron.cronTime.source).toBe('0 0 2-8 * * *');
      expect(cron.cronTime.timeZone).toBe('Africa/Douala');
    });
  });

  describe('the night’s run', () => {
    it('is one for two instances at 02:00, MMGate asked once, one email (AC 4)', async () => {
      await received();
      answers(13_690);
      job.clock = at(2);
      await asReal(() => Promise.all([job.run(), job.run()]));
      job.clock = at(2, 0, 1);
      await asReal(() => job.run());
      expect(await runs()).toHaveLength(1);
      expect(balance).toHaveBeenCalledTimes(1);
      expect(await told()).toHaveLength(1);
      expect(await journal()).toHaveLength(1);
    }, 30_000);

    it('tries again each hour on the same row while MMGate cannot be reached (AC 5)', async () => {
      await received();
      balance.mockImplementation(async () => {
        throw new ProviderUnreachable('timeout');
      });
      for (const hour of [2, 3, 4]) expect(await night(hour)).toBe('failed');
      const [failed] = await runs();
      expect(failed).toMatchObject({ verdict: null, failure: 'UNREACHABLE', attempts: 3 });
      answers(L1);
      expect(await night(5)).toBe('done');
      expect(await runs()).toEqual([expect.objectContaining({ id: failed!.id, verdict: 'MATCH', failure: null, attempts: 4, toldAt: null })]);
      expect(await told()).toEqual([]);
      expect(codes()).toEqual([]);
    });

    it('tells once that MMGate stayed silent until 08:00, not again the next night (AC 5)', async () => {
      await received();
      balance.mockImplementation(async () => ({ kind: 'unknown', raw: { route: 'balance', etat: null, codeInterpretation: null } }));
      for (const hour of [2, 7]) await night(hour);
      expect(await told()).toEqual([]);
      await night(8);
      expect(await lastRun()).toMatchObject({ failure: 'NOT_A_BALANCE', toldAt: expect.any(Date) });
      await night(8, 0, 30);
      await night(8, 1);
      expect(await told()).toHaveLength(1);
      expect(codes()).toEqual(['RECONCILIATION_NO_ANSWER']);
      // No difference was found: nothing for the journal.
      expect(await journal()).toEqual([]);
    });

    it('says a refused token apart from an answer that is no balance (review 1)', async () => {
      balance.mockImplementation(async () => ({ kind: 'auth' }));
      await night(8);
      expect(await lastRun()).toMatchObject({ failure: 'REFUSED', verdict: null });
      const [mail] = await told();
      expect(mail!.subject).toBe('Argent : MMGate a refusé notre accès');
    });

    it('tells the silent night when the database’s clock is a little behind at 08:00 (review 1)', async () => {
      balance.mockImplementation(async () => {
        throw new ProviderUnreachable('timeout');
      });
      // The job fires at 08:00 by the machine's clock: the database may still read 07:59.
      await night(7, 0, 59);
      expect(await lastRun()).toMatchObject({ toldAt: expect.any(Date) });
      expect(await told()).toHaveLength(1);
    });

    /** MMGate cannot be reached from now on. */
    const silent = () =>
      balance.mockImplementation(async () => {
        throw new ProviderUnreachable('timeout');
      });

    it('stores a balance read that throws anything else as a failed night, said at 08:00 (review 2)', async () => {
      await received();
      balance.mockImplementation(async () => {
        throw new TypeError('a fault of the adapter');
      });
      expect(await night(2)).toBe('failed');
      expect(await lastRun()).toMatchObject({ verdict: null, failure: 'NOT_A_BALANCE', toldAt: null });
      expect(codes()).toEqual(['PROVIDER_ERROR']);
      expect(await night(8)).toBe('failed');
      expect(await lastRun()).toMatchObject({ attempts: 2, toldAt: expect.any(Date) });
      expect(await told()).toHaveLength(1);
      expect(codes()).toContain('RECONCILIATION_NO_ANSWER');
    });

    it('says a silence at once when its reason changes (review 2)', async () => {
      silent();
      await night(8);
      balance.mockImplementation(async () => ({ kind: 'auth' }));
      await night(8, 1);
      expect(await told()).toHaveLength(2);
      expect((await told())[1]!.subject).toBe('Argent : MMGate a refusé notre accès');
      await night(8, 2);
      expect(await told()).toHaveLength(2);
    });

    it('says a silence again once MMGate has answered in between (review 2)', async () => {
      await received();
      silent();
      await night(8);
      answers(L1);
      await night(2, 1);
      silent();
      await night(8, 2);
      expect(await told()).toHaveLength(2);
    });

    it('does not say a difference again because a silent night came between (review 2)', async () => {
      await received();
      answers(13_690);
      await night();
      silent();
      await night(8, 1);
      answers(13_690);
      await night(2, 2);
      expect(await lastRun()).toMatchObject({ verdict: 'DRIFT', toldAt: null });
      expect(await told()).toHaveLength(2);
    });

    it('tells a silent night’s holes again only when they change (review 2)', async () => {
      const first = await received('first');
      const second = await received('second');
      await unbook(first.operationId);
      silent();
      await night(8);
      await night(8, 1);
      expect(await told()).toHaveLength(1);
      await unbook(second.operationId);
      await night(8, 2);
      expect(await told()).toHaveLength(2);
    });

    it('never writes over a verdict another try stored meanwhile (review 1)', async () => {
      await received();
      balance.mockImplementation(async () => {
        throw new ProviderUnreachable('timeout');
      });
      await night(2);
      answers(13_690);
      const day = (await lastRun()).day;
      let release!: () => void;
      const released = new Promise<void>((resolve) => (release = resolve));
      let stored!: () => void;
      const written = new Promise<void>((resolve) => (stored = resolve));
      // Another try ends the row but has not committed when this one reads it.
      const other = prisma.$transaction(
        async (tx) => {
          await tx.reconciliationRun.updateMany({ where: { day }, data: { verdict: 'MATCH', failure: null, soldeXaf: 15_690n, cashXaf: 15_690n, paidNotBookedXaf: 0n, inFlightOutXaf: 0n, inFlightInXaf: 0n, feeMaxXaf: 471n, differenceXaf: 0n } });
          stored();
          await released;
        },
        { timeout: 30_000 },
      );
      await written;
      const mine = night(3);
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      release();
      await other;
      expect(await mine).toBe('already');
      expect(await lastRun()).toMatchObject({ verdict: 'MATCH', differenceXaf: 0n, toldAt: null });
      expect(await told()).toEqual([]);
    });

    it('reads everything again when a payment settles between the two reads (AC 6)', async () => {
      await received();
      const late = await order('late');
      await asks(late);
      balance.mockImplementationOnce(async () => {
        await settle();
        return { kind: 'solde', amount: L1 * 2 };
      });
      balance.mockImplementation(async () => ({ kind: 'solde', amount: L1 * 2 }));
      await night();
      expect(balance).toHaveBeenCalledTimes(2);
      expect(await lastRun()).toMatchObject({ verdict: 'MATCH', cashXaf: 31_380n });
      expect(await told()).toEqual([]);
    });

    it('gives up after three new reads while the money still moves', async () => {
      await received();
      balance.mockImplementation(async () => {
        await cashIn(1);
        return { kind: 'solde', amount: L1 };
      });
      expect(await night()).toBe('failed');
      expect(balance).toHaveBeenCalledTimes(4);
      expect(await lastRun()).toMatchObject({ failure: 'MOVING', verdict: null });
    });

    it('keeps a run 400 days, and always the last', async () => {
      await night(2);
      await night(2, 1);
      await night(2, 402);
      expect((await runs()).map((run) => run.day.toISOString().slice(0, 10))).toEqual(['2027-03-03', '2028-04-07']);
      await prisma.reconciliationRun.deleteMany({ where: { day: new Date('2028-04-07') } });
      await night(2, 900);
      expect(await runs()).toHaveLength(2);
    });
  });

  describe('what does not add up in the entries, whatever the sums', () => {
    it('tells at once when one hole is replaced by another (review 1)', async () => {
      const first = await received('first');
      const second = await received('second');
      answers(L1 * 2);
      await unbook(first.operationId);
      await cashIn(L1);
      answers(L1 * 2);
      await night();
      expect(await told()).toHaveLength(1);
      // The first is booked again, the second lost: same counts, another payment.
      await post({ kind: 'COLLECTION', id: first.operationId }, [debit('PROVIDER_CASH', L1), credit('ESCROW_HELD', L1, { orderId: first.id, storeId: first.storeId })]);
      await unbook(second.operationId);
      await night(2, 1);
      expect((await lastRun()).gaps).toMatchObject({ unbooked: { count: 1, ids: [second.operationId] } });
      expect(await told()).toHaveLength(2);
    });


    it('lists a payment received with no entry, and tells it with no difference (AC 7)', async () => {
      const paid = await received();
      await unbook(paid.operationId);
      await night();
      const run = await lastRun();
      expect(run).toMatchObject({ verdict: 'MATCH', differenceXaf: 0n, gapCount: 1, toldAt: expect.any(Date) });
      expect(run.gaps).toMatchObject({ unbooked: { count: 1, ids: [paid.operationId] }, stray: { count: 0 }, payouts: { count: 0 } });
      expect(await told()).toHaveLength(1);
      expect(codes()).toEqual(['RECONCILIATION_GAP']);
      expect(await journal()).toHaveLength(1);
    });

    it.each([
      ['no operation at all', async (paid: Order & { operationId: string }) => {
        const id = randomUUID();
        await post({ kind: 'COLLECTION', id }, [debit('PROVIDER_CASH', 500), credit('SUSPENSE', 500, { orderId: paid.id })]);
        return id;
      }],
      ['a cancelled operation', async (paid: Order & { operationId: string }) => {
        await prisma.providerOperation.update({ where: { id: paid.operationId }, data: { state: 'CANCELLED' } });
        return paid.operationId;
      }],
      ['another order than its payment', async (paid: Order & { operationId: string }) => {
        await unbook(paid.operationId);
        await post({ kind: 'COLLECTION', id: paid.operationId }, [debit('PROVIDER_CASH', L1), credit('ESCROW_HELD', L1, { orderId: spare.id, storeId: spare.storeId })]);
        return paid.operationId;
      }],
      ['15 689 F for 15 690 F', async (paid: Order & { operationId: string }) => {
        await unbook(paid.operationId);
        await post({ kind: 'COLLECTION', id: paid.operationId }, [debit('PROVIDER_CASH', L1 - 1), credit('ESCROW_HELD', L1 - 1, { orderId: paid.id, storeId: paid.storeId })]);
        return paid.operationId;
      }],
      ['held for an expired order', async (paid: Order & { operationId: string }) => {
        await prisma.providerOperation.update({ where: { id: paid.operationId }, data: { orderOutcome: 'EXPIRED' } });
        return paid.operationId;
      }],
    ])('lists an entry with %s (AC 8)', async (_, spoil) => {
      const paid = await received();
      const listed = await spoil(paid);
      answers(L1);
      await night();
      expect((await lastRun()).gaps).toMatchObject({ stray: { count: 1, ids: [listed] } });
    });

    it('lists an ended payout whose cash out is not what MMGate paid, and no other (AC 9)', async () => {
      await available(100_000);
      const none = await disbursement('SUCCEEDED', 14_000, [[14_000, 'SUCCEEDED']]);
      const short = await disbursement('SUCCEEDED', 14_000, [[14_000, 'SUCCEEDED']]);
      await paidOut(short, 14_000, 13_999);
      const right = await disbursement('SUCCEEDED', 14_000, [[14_000, 'SUCCEEDED']]);
      await paidOut(right, 14_000, 14_000);
      const partly = await disbursement('FAILED', 14_000, [[9_999, 'SUCCEEDED'], [4_001, 'CANCELLED']]);
      await paidOut(partly, 14_000, 9_999);
      await night();
      const { gaps } = (await lastRun()) as unknown as { gaps: { payouts: { count: number; ids: string[] } } };
      expect(gaps.payouts.count).toBe(2);
      expect([...gaps.payouts.ids].sort()).toEqual([none, short].sort());
    });

    it('counts a refund sent by 08-07 as it counts a payout: nothing missing, nothing written wrong', async () => {
      const paid = await received('refunded');
      // Paid twice: the second payment is set aside, then owed back to the paying number.
      const { intentId } = await prisma.providerOperation.findUniqueOrThrow({ where: { id: paid.operationId } });
      await prisma.providerOperation.create({ data: { intentId, kind: 'COLLECT', state: 'ACCEPTED', idoper: `SIM-pays-${randomUUID()}`, nextPollAt: new Date() } });
      await settle();
      expect(await app.get(RefundSweeps).sweep()).toBe(1);

      // Queued, not asked yet: all of it is still at MMGate.
      answers(2 * L1);
      await night();
      expect(await lastRun()).toMatchObject({ verdict: 'MATCH', cashXaf: BigInt(2 * L1), inFlightOutXaf: 0n, differenceXaf: 0n });

      await prisma.moneyOutGate.updateMany({ data: { stoppedAt: null, stopCode: null, stopId: null, stopDisbursementId: null, alertedAt: null } });
      for (let run = 1; run <= 14; run++) await app.get(DisbursementJob).tick((time) => new Date(time.getTime() + run * 6_000));
      expect(await prisma.refund.findFirstOrThrow({ where: { orderId: paid.id } })).toMatchObject({ status: 'PAID', paidXaf: L1 });

      answers(L1);
      await night(2, 1);
      expect(await lastRun()).toMatchObject({ verdict: 'MATCH', cashXaf: BigInt(L1), paidNotBookedXaf: 0n, inFlightOutXaf: 0n, differenceXaf: 0n, gapCount: 0 });
    });
  });

  it('changes no money, operation nor order, and asks MMGate nothing but its balance (AC 10)', async () => {
    const paid = await received();
    const payout = await disbursement('IN_PROGRESS', 14_000, [[14_000, 'ACCEPTED']]);
    await unbook(paid.operationId);
    const moneyRows = () =>
      Promise.all([
        prisma.ledgerTransaction.findMany({ orderBy: { id: 'asc' } }),
        prisma.ledgerEntry.findMany({ orderBy: { id: 'asc' } }),
        prisma.providerOperation.findMany({ orderBy: { id: 'asc' } }),
        prisma.disbursement.findMany({ where: { id: payout } }),
        prisma.moneyOutGate.findMany(),
        prisma.order.findMany({ where: { id: paid.id } }),
      ]);
    const before = await moneyRows();
    const others = (['collect', 'disburse', 'status'] as const).map((method) => vi.spyOn(provider, method));
    await night();
    expect(await moneyRows()).toEqual(before);
    for (const call of others) expect(call).not.toHaveBeenCalled();
    expect(balance).toHaveBeenCalledTimes(1);
  });
});
