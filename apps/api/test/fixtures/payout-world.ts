import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomInt, randomUUID } from 'node:crypto';
import { type Mock, vi } from 'vitest';
import { configureApp } from '../../src/app.setup.js';
import { type SentMessage, WhatsAppMessageSender, type WhatsAppLanguage, type WhatsAppMessageTemplate } from '../../src/common/phone-messages/whatsapp-message-sender.js';
import { ErrorReporter } from '../../src/common/reporting/error-reporter.js';
import { balanceOf, credit, debit, Ledger, type LedgerLine } from '../../src/ledger/public/index.js';
import {
  DisbursementJob,
  Disbursements,
  MmgateProvider,
  MONEY_OUT_CONFIG,
  type MoneyOutConfig,
  PAYMENT_PROVIDER,
  PAYOUT_BATCH_CONFIG,
  type PaymentProvider,
  PayoutBatch,
  type PayoutBatchConfig,
  PayoutHook,
  ProviderUnreachable,
} from '../../src/payments/public/index.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { cartWorld } from './cart-world.js';
import { expectLedger } from './ledger-world.js';

// One address reads the shops' view many times a minute; the global throttler (120) would answer 429.
const throttleLimit = process.env.THROTTLE_LIMIT;
process.env.THROTTLE_LIMIT = '1000000';
const { AppModule } = await import('../../src/app.module.js');
if (throttleLimit === undefined) delete process.env.THROTTLE_LIMIT;
else process.env.THROTTLE_LIMIT = throttleLimit;

/*
 * The 10:00 payouts (story 08-06) as their e2e files drive them: the whole app with its real hook,
 * money released through real orders, collections and ledger entries, the batch run at a Douala time
 * of the test's choosing, then 08-14's job sending through the simulated provider (or MMGate's bodies
 * read by the real adapter over a fake network).
 */

const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export class WhatsAppBox extends WhatsAppMessageSender {
  readonly sent: { phone: string; template: WhatsAppMessageTemplate; language: WhatsAppLanguage; params: readonly string[] }[] = [];
  send(phone: string, template: WhatsAppMessageTemplate, language: WhatsAppLanguage, params: readonly string[]): Promise<SentMessage> {
    this.sent.push({ phone, template, language, params });
    return Promise.resolve({ providerMessageId: `wamid.payouts-${randomUUID()}` });
  }
  sendText(): Promise<SentMessage> {
    return Promise.reject(new Error('not used'));
  }
}

export type Body = Record<string, unknown> | 'unreachable';
/** MMGate inserted it: the simulated provider reads this IDOPER's script at each status read. */
export const inserted = (script: 'pays' | 'refused' | 'ignored'): Body => ({ ETAT: 300, IDOPER: `SIM-${script}-` });

export type ShopNumber = 'active' | 'none' | 'unconfirmed' | 'scheduled' | 'blocked';
export type Money = { booksXaf: number; deliveryFeeXaf?: number; buyerFeeXaf?: number; shopFeeXaf?: number };

export function payoutWorld(prefix: string) {
  const captured: Mock<(error: unknown, context: Record<string, unknown>) => void> = vi.fn();
  const whatsapp = new WhatsAppBox();
  let script: Body[] = [];
  let offset = 0;
  const storeIds: string[] = [];
  const ownerIds: string[] = [];
  const cart = cartWorld(prefix, () => world.app, () => world.prisma);

  const world = {
    captured,
    whatsapp,
    cart,
    app: undefined as unknown as INestApplication,
    prisma: undefined as unknown as PrismaService,
    batch: undefined as unknown as PayoutBatch,
    job: undefined as unknown as DisbursementJob,
    doors: undefined as unknown as Disbursements,
    ledger: undefined as unknown as Ledger,
    hook: undefined as unknown as PayoutHook,
    provider: undefined as unknown as PaymentProvider,
    money: undefined as unknown as MoneyOutConfig,
    config: undefined as unknown as PayoutBatchConfig,
    /** Every call to `disburse` since the test began. */
    sent: undefined as unknown as Mock<PaymentProvider['disburse']>,
    /** Douala's today, by the database. */
    today: '',

    start: async () => {
      const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(ErrorReporter)
        .useValue({ capture: captured, flush: async () => true })
        .overrideProvider(WhatsAppMessageSender)
        .useValue(whatsapp)
        .compile();
      world.app = configureApp(moduleRef.createNestApplication());
      await world.app.init();
      world.prisma = world.app.get(PrismaService);
      world.batch = world.app.get(PayoutBatch);
      world.job = world.app.get(DisbursementJob);
      world.doors = world.app.get(Disbursements);
      world.ledger = world.app.get(Ledger);
      world.hook = world.app.get(PayoutHook);
      world.provider = world.app.get<PaymentProvider>(PAYMENT_PROVIDER);
      world.money = world.app.get<MoneyOutConfig>(MONEY_OUT_CONFIG);
      world.config = world.app.get<PayoutBatchConfig>(PAYOUT_BATCH_CONFIG);
      const [row] = await world.prisma.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS "now"`;
      // Douala is UTC+1, with no summer time.
      world.today = new Date(row!.now.getTime() + HOUR).toISOString().slice(0, 10);
    },

    /** Everything this file made, and every disbursement (those tables are these files' own): the gate open. */
    clear: async () => {
      const { prisma } = world;
      const stores = storeIds.splice(0);
      const owners = ownerIds.splice(0);
      const orders = await prisma.order.findMany({ where: { storeId: { in: stores } }, select: { id: true } });
      const orderIds = orders.map((o) => o.id);
      await prisma.notification.deleteMany({ where: { refType: 'Payout' } });
      await prisma.payout.deleteMany({});
      await prisma.providerOperation.deleteMany({ where: { kind: 'DISBURSE' } });
      while ((await prisma.disbursement.deleteMany({ where: { retry: { is: null } } })).count > 0);
      await prisma.moneyOutGate.updateMany({ data: { stoppedAt: null, stopCode: null, stopId: null, alertedAt: null } });
      // The ledger refuses a DELETE: its triggers are off for this one transaction, on a test database.
      await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe('ALTER TABLE "LedgerEntry" DISABLE TRIGGER USER');
        await tx.$executeRawUnsafe('ALTER TABLE "LedgerTransaction" DISABLE TRIGGER USER');
        const ids = (await tx.ledgerTransaction.findMany({ where: { entries: { some: { OR: [{ storeId: { in: stores } }, { orderId: { in: orderIds } }] } } }, select: { id: true } })).map((t) => t.id);
        await tx.ledgerEntry.deleteMany({ where: { transactionId: { in: ids } } });
        await tx.ledgerTransaction.deleteMany({ where: { id: { in: ids } } });
        await tx.$executeRawUnsafe('ALTER TABLE "LedgerEntry" ENABLE TRIGGER USER');
        await tx.$executeRawUnsafe('ALTER TABLE "LedgerTransaction" ENABLE TRIGGER USER');
      });
      await prisma.orderEscrow.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.providerOperation.deleteMany({ where: { intent: { orderId: { in: orderIds } } } });
      await prisma.paymentIntent.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.payoutNumber.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.auditEntry.deleteMany({ where: { OR: [{ subjectType: 'Store', subjectId: { in: stores } }, { subjectType: 'MoneyOutGate' }] } });
      await cart.cleanUp(owners);
    },

    reset: async () => {
      vi.restoreAllMocks();
      await world.clear();
      captured.mockReset();
      whatsapp.sent.length = 0;
      script = [];
      offset = 0;
      world.money.enabled = true;
      world.money.dailyMaxXaf = 1_000_000;
      world.config.enabled = true;
      const simulated = world.provider.disburse.bind(world.provider);
      world.sent = vi.spyOn(world.provider, 'disburse').mockImplementation(async (request) => {
        const next = script.shift();
        if (next === undefined) return simulated(request);
        if (next === 'unreachable') throw new ProviderUnreachable('timeout');
        const answer = { MONT: request.amountXaf, ...next, ...(next.IDOPER ? { IDOPER: `${next.IDOPER as string}${request.partnerRef}` } : {}) };
        return new MmgateProvider('fake-partner-token', 'https://mmgate.example', async () => ({ text: async () => JSON.stringify(answer) })).disburse(request);
      });
    },

    /** MMGate's bodies for the next calls, one each; then the simulated provider's. */
    answers: (...bodies: Body[]) => {
      script.push(...bodies);
    },

    /** An MTN number of its own, ending in `digit`, which picks the simulated provider's script. */
    msisdn: (digit = 0) => `67${String(randomInt(0, 1_000_000)).padStart(6, '0')}${digit}`,

    /** A confirmed number of `storeId`, the one paid now (or from `activeFrom`). */
    confirmed: async (storeId: string, msisdn: string, { activeFrom = new Date(Date.now() - HOUR), change = false, status = 'ACTIVE' as 'ACTIVE' | 'SCHEDULED' } = {}) => {
      const confirmedAt = new Date(activeFrom.getTime() - (change ? 73 : 0) * HOUR);
      const row = await world.prisma.payoutNumber.create({
        data: { storeId, operator: 'MTN', msisdn, status, change, codeVerifiedAt: confirmedAt, holderCheckedAt: confirmedAt, confirmedByShopAt: confirmedAt, confirmedAt, activeFrom },
      });
      return row;
    },

    /** The shop changes its number: the new one is already payable. */
    changeNumber: async (storeId: string, msisdn: string) => {
      await world.prisma.payoutNumber.updateMany({ where: { storeId, status: 'ACTIVE' }, data: { status: 'REPLACED', replacedAt: new Date() } });
      return world.confirmed(storeId, msisdn, { change: true });
    },

    /** A shop with its owner account and, by default, a number ending in `digit` that may be paid. */
    shop: async (label: string, { number = 'active' as ShopNumber, digit = 0 } = {}) => {
      const owner = await cart.reader(`owner-${label}`);
      ownerIds.push(owner.id);
      const { email } = await world.prisma.user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() }, select: { email: true } });
      const store = await cart.shop(`Page 237 ${label}`);
      storeIds.push(store.id);
      await world.prisma.store.update({ where: { id: store.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id } });
      const msisdn = world.msisdn(digit);
      if (number === 'active') await world.confirmed(store.id, msisdn);
      if (number === 'scheduled') await world.confirmed(store.id, msisdn, { status: 'SCHEDULED', activeFrom: new Date(Date.now() + 48 * HOUR) });
      if (number === 'unconfirmed') await world.prisma.payoutNumber.create({ data: { storeId: store.id, operator: 'MTN', msisdn } });
      if (number === 'blocked') {
        const row = await world.confirmed(store.id, msisdn);
        await world.prisma.payoutNumber.update({ where: { id: row.id }, data: { status: 'REFUSED' } });
      }
      return { id: store.id, msisdn, owner: { ...owner, email } };
    },

    /**
     * An order of the shop paid, handed over and released: its collection and release entries, as
     * 08-04 and 08-13 book them. By default 14 000 F with no fee, all of it the shop's.
     */
    order: async (storeId: string, money: Money = { booksXaf: 14_000 }) => {
      const { booksXaf, deliveryFeeXaf = 0, buyerFeeXaf = 0, shopFeeXaf = 0 } = money;
      const fees = buyerFeeXaf + shopFeeXaf;
      const totalXaf = booksXaf + deliveryFeeXaf + buyerFeeXaf;
      const buyer = await cart.reader(`buyer-${randomUUID().slice(0, 6)}`);
      ownerIds.push(buyer.id);
      const order = await world.prisma.order.create({
        data: {
          ref: `BNH-${String(randomInt(0, 10_000)).padStart(4, '0')}-${String(randomInt(0, 10_000)).padStart(4, '0')}`,
          buyerId: buyer.id,
          storeId,
          mode: 'CUSTOMER_PICKUP',
          booksXaf,
          deliveryFeeXaf,
          totalXaf,
          commissionRateBps: fees ? 1000 : 0,
          providerFeeBps: fees ? 300 : 0,
          buyerShareBps: 10_000,
          buyerFeeXaf,
          shopFeeXaf,
          holdExpiresAt: new Date(Date.now() + 30 * DAY),
          idempotencyKey: randomUUID(),
        },
        select: { id: true },
      });
      const intent = await world.prisma.paymentIntent.create({ data: { orderId: order.id, purpose: 'COLLECTION', amountXaf: totalXaf, operator: 'MTN', msisdn: '671731450' }, select: { id: true } });
      const operation = await world.prisma.providerOperation.create({
        data: { intentId: intent.id, kind: 'COLLECT', state: 'SUCCEEDED', idoper: `OP-${randomUUID()}`, settledAt: new Date(), orderOutcome: 'PAID' },
        select: { id: true },
      });
      const post = (kind: 'COLLECTION' | 'ESCROW_RELEASE', id: string, lines: LedgerLine[]) => world.prisma.$transaction((tx) => world.ledger.post(tx, { origin: { kind, id }, lines }));
      await world.prisma.orderEscrow.create({ data: { orderId: order.id, storeId, operationId: operation.id, heldAt: new Date() } });
      await post('COLLECTION', operation.id, [debit('PROVIDER_CASH', totalXaf), credit('ESCROW_HELD', totalXaf, { orderId: order.id, storeId })]);
      const release = () =>
        world.prisma.$transaction(async (tx) => {
          await tx.orderEscrow.update({ where: { orderId: order.id }, data: { closedAt: new Date(), closedAs: 'RELEASED' } });
          await world.ledger.post(tx, {
            origin: { kind: 'ESCROW_RELEASE', id: order.id },
            lines: [
              debit('ESCROW_HELD', totalXaf, { orderId: order.id, storeId }),
              credit('SHOP_AVAILABLE', booksXaf + deliveryFeeXaf - shopFeeXaf, { orderId: order.id, storeId }),
              ...(fees ? [credit('PLATFORM_REVENUE', fees, { orderId: order.id, storeId })] : []),
            ],
          });
        });
      return { id: order.id, release };
    },

    /** `amountXaf` of books released to the shop. */
    released: async (storeId: string, money: Money | number = 14_000) => {
      const order = await world.order(storeId, typeof money === 'number' ? { booksXaf: money } : money);
      await order.release();
      return order;
    },

    /** An instant in Douala, `days` after today. */
    at: (days = 0, time = '10:00') => new Date(Date.parse(`${world.today}T${time}:00+01:00`) + days * DAY),
    /** One pass of the batch at that instant. */
    pass: (days = 0, time = '10:00') => world.batch.pass(() => world.at(days, time)),

    /** One run of 08-14's job, `ms` later than the last one. */
    tick: async (ms = 0) => {
      offset += ms;
      await world.job.tick((time) => new Date(time.getTime() + offset));
    },
    /** Runs the job until nothing of these shops' payouts is queued or being sent. */
    send: async (runs = 30) => {
      for (let run = 0; run < runs; run++) {
        await world.tick(run === 0 ? 0 : 6_000);
        if ((await world.prisma.disbursement.count({ where: { status: { in: ['QUEUED', 'IN_PROGRESS'] } } })) === 0) return;
      }
    },

    payouts: (storeId: string) => world.prisma.payout.findMany({ where: { storeId }, orderBy: { day: 'asc' }, include: { disbursement: true } }),
    available: (storeId: string) => balanceOf(world.prisma, 'SHOP_AVAILABLE', { storeId }),
    inFlight: (storeId: string) => balanceOf(world.prisma, 'PAYOUT_IN_FLIGHT', { storeId }),
    /** The entries under the payout's disbursement, as stored (debit +, credit −). */
    entries: async (disbursementId: string) => {
      const transactions = await world.prisma.ledgerTransaction.findMany({ where: { originId: disbursementId }, include: { entries: true }, orderBy: { createdAt: 'asc' } });
      return transactions.map((t) => [t.originKind, Object.fromEntries(t.entries.map((e) => [e.account, Number(e.amountXaf)]))] as const);
    },
    journal: async (storeId: string) =>
      (await world.prisma.auditEntry.findMany({ where: { subjectType: 'Store', subjectId: storeId, action: { in: ['PAYOUT_SENT', 'PAYOUT_FAILED', 'PAYOUT_HELD'] } }, orderBy: { createdAt: 'asc' } })).map((l) => ({
        action: l.action,
        after: l.after as Record<string, unknown>,
      })),
    messages: (payoutId: string) => world.prisma.notification.findMany({ where: { refType: 'Payout', refId: payoutId }, select: { id: true, kind: true, userId: true }, orderBy: { kind: 'asc' } }),
    /** The whole ledger of these shops, worked out again (every order of each). */
    checkLedger: async (...stores: string[]) => {
      const orders = await world.prisma.order.findMany({ where: { storeId: { in: stores } }, select: { id: true } });
      await expectLedger(world.prisma, orders.map((o) => o.id));
    },
    gate: () => world.doors.gate(),
  };

  return world;
}
