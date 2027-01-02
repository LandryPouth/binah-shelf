import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuditService, SYSTEM_ACTOR_ID } from '../../audit/public/index.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { RefundCause } from '../../generated/prisma/enums.js';
import { outcomeOf } from '../../disputes/public/index.js';
import { balanceOf, bookedOn, credit, debit, Ledger } from '../../ledger/public/index.js';
import { disputeOrderById, type EscrowFacts, lockEscrowFacts, lockOrderShop } from '../../orders/public/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { databaseNow } from '../database-clock.js';
import { Disbursements } from '../disbursements/disbursements.service.js';
import { MONEY_OUT_CONFIG, type MoneyOutConfig } from '../disbursements/money-out.config.js';
import { DISPUTE_CAUSE, type HeldRefund, heldRefund, type Payer, payerOperator, refundConfig, RefundRefused, SET_ASIDE_CAUSE, waitingReason } from './refund-rule.js';

type NewRefund = {
  order: EscrowFacts;
  cause: RefundCause;
  originId: string;
  /** The collection given back: its number. */
  operationId: string;
  taken: 'ESCROW_HELD' | 'SUSPENSE';
  refund: HeldRefund;
};

/**
 * The refunds that start by themselves (story 08-07): a dispute agreed or decided, and money received
 * that paid nothing. Each in one transaction that takes the order's row first (`FOR UPDATE`), then the
 * shop's (`FOR SHARE` only), re-reads everything, and writes the refund, its disbursement and the
 * ledger's `REFUND_OWED` together, or nothing. Nobody types an amount or a number.
 */
@Injectable()
export class Refunds {
  /** Read at start: a wrong value stops the API, naming the variable. */
  private readonly config = refundConfig();

  /**
   * The waiting refunds whose last try threw: they hold no newer one until tried again. In memory:
   * every run tries the waiting ones before anything else, so a restart learns them again at once.
   */
  private readonly threw = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly ledger: Ledger,
    private readonly disbursements: Disbursements,
    @Inject(MONEY_OUT_CONFIG) private readonly money: MoneyOutConfig,
  ) {}

  get toOrange(): boolean {
    return this.config.toOrange;
  }

  /**
   * The refund of an order's dispute, from the money held: only an order still held, with no refund
   * booked yet. False when there is nothing to do (also: someone did it).
   */
  fromDispute(orderId: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.locked(tx, orderId);
      if (!order) return false;
      const escrow = await tx.orderEscrow.findUnique({ where: { orderId } });
      // Released meanwhile: a debt of the shop, story 08-15.
      if (!escrow || escrow.closedAt || escrow.refundBookedAt) return false;
      const settled = (await outcomeOf(tx, orderId)).find((outcome) => outcome.outcome !== 'NO_REFUND');
      if (!settled || (await tx.refund.count({ where: { originId: settled.disputeId } })) > 0) return false;
      const lines = (await disputeOrderById(tx, orderId))?.items ?? [];
      const refund = heldRefund(
        order,
        lines.map(({ id, quantity, unitPriceXaf }) => ({ orderItemId: id, quantity, unitPriceXaf })),
        escrow.refundedBooksXaf,
        await balanceOf(tx, 'ESCROW_HELD', { orderId }),
        settled.outcome === 'REFUND_ALL' ? 'ALL' : { itemIds: settled.refundItemIds },
      );
      if (!refund) return false;
      await this.write(tx, { order, cause: DISPUTE_CAUSE[settled.outcomeBy], originId: settled.disputeId, operationId: escrow.operationId, taken: 'ESCROW_HELD', refund });
      // Nothing left held: the escrow is closed here, or 08-13 would wait on it for ever.
      const now = await databaseNow(tx);
      const { count } = await tx.orderEscrow.updateMany({
        where: { orderId, closedAt: null, refundBookedAt: null },
        data: { refundBookedAt: now, refundedBooksXaf: escrow.refundedBooksXaf + refund.booksXaf, ...(refund.whole ? { closedAt: now, closedAs: 'REFUNDED' } : {}) },
      });
      if (count !== 1) throw new Error(`The escrow of order ${orderId} moved under its order's lock`);
      return true;
    });
  }

  /**
   * The refund of a successful collection that paid nothing (late, twice, a suspended shop), whole,
   * from the money set aside, once 08-04 has booked it there. Nothing held moves.
   */
  fromSetAside(operationId: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.providerOperation.findUnique({ where: { id: operationId }, select: { intent: { select: { orderId: true } } } });
      if (!found?.intent) return false;
      const { orderId } = found.intent;
      const order = await this.locked(tx, orderId);
      if (!order) return false;
      const operation = await tx.providerOperation.findUniqueOrThrow({ where: { id: operationId }, select: { kind: true, state: true, orderOutcome: true } });
      if (operation.kind !== 'COLLECT' || operation.state !== 'SUCCEEDED' || !operation.orderOutcome || operation.orderOutcome === 'PAID') return false;
      if ((await tx.refund.count({ where: { originId: operationId } })) > 0) return false;
      // What was set aside for this collection, and it is still there: not booked yet, the next minute.
      const amountXaf = await bookedOn(tx, { kind: 'COLLECTION', id: operationId }, 'SUSPENSE');
      if (amountXaf === 0) return false;
      if ((await balanceOf(tx, 'SUSPENSE', { orderId })) < amountXaf) throw new RefundRefused('HELD_MISMATCH');
      await this.write(tx, {
        order,
        cause: SET_ASIDE_CAUSE[operation.orderOutcome],
        originId: operationId,
        operationId,
        taken: 'SUSPENSE',
        refund: { amountXaf, booksXaf: 0, whole: true, items: [] },
      });
      return true;
    });
  }

  /**
   * A refund that waited leaves, the number and the day's room checked again: one for an Orange number
   * once `REFUND_TO_ORANGE=on`, one above the day's limit once there is room. A try that throws is
   * thrown on, and kept in mind for `room()`.
   */
  async sendWaiting(refundId: string): Promise<boolean> {
    this.threw.delete(refundId);
    try {
      return await this.trySendWaiting(refundId);
    } catch (error) {
      this.threw.add(refundId);
      throw error;
    }
  }

  private trySendWaiting(refundId: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.refund.findUnique({ where: { id: refundId }, select: { orderId: true } });
      if (!found || !(await this.locked(tx, found.orderId))) return false;
      const refund = await tx.refund.findUniqueOrThrow({ where: { id: refundId } });
      if (refund.status !== 'WAITING_OWNER' || (refund.reason !== 'DAILY_LIMIT' && !(refund.reason === 'ORANGE_NUMBER' && this.toOrange))) return false;
      const payer = await this.payer(tx, refund.operationId);
      const reason = waitingReason(payer, refund.amountXaf, this.toOrange, await this.room(tx, refund));
      if (reason) {
        // A new reason is told at once; the same one once a day, as before.
        if (reason !== refund.reason) await tx.refund.update({ where: { id: refundId }, data: { reason, alertedAt: null } });
        return false;
      }
      const disbursementId = await this.queue(tx, refundId, payer, refund.amountXaf);
      await tx.refund.update({ where: { id: refundId }, data: { status: 'QUEUED', reason: null, disbursementId, alertedAt: null } });
      return true;
    });
  }

  /**
   * The day's room a refund may take: none while an older one waits for room and could fit in an empty
   * day, or smaller newer ones would pass it for ever. One above the whole limit holds nobody, and so
   * does one whose last try threw.
   * `asking`: the refund that already waits; none for a new one, younger than all.
   */
  private async room(tx: Prisma.TransactionClient, asking?: { id: string; createdAt: Date }): Promise<number> {
    const older = await tx.refund.count({
      where: {
        status: 'WAITING_OWNER',
        reason: 'DAILY_LIMIT',
        amountXaf: { lte: this.disbursements.dailyMaxXaf },
        id: { notIn: [...this.threw] },
        // The order of `sendWaiting`: the date, then the id.
        ...(asking ? { OR: [{ createdAt: { lt: asking.createdAt } }, { createdAt: asking.createdAt, id: { lt: asking.id } }] } : {}),
      },
    });
    return older > 0 ? 0 : this.disbursements.roomXaf(tx, await databaseNow(tx), this.money.dailyMaxXaf);
  }

  /** The order first, then its shop, shared, never stronger: a shop's own writes take them the other way. */
  private async locked(tx: Prisma.TransactionClient, orderId: string): Promise<EscrowFacts | null> {
    const order = await lockEscrowFacts(tx, orderId);
    if (order) await lockOrderShop(tx, orderId);
    return order;
  }

  private async write(tx: Prisma.TransactionClient, { order, cause, originId, operationId, taken, refund }: NewRefund): Promise<void> {
    const id = randomUUID();
    const { amountXaf, booksXaf, whole, items } = refund;
    const payer = await this.payer(tx, operationId);
    const reason = waitingReason(payer, amountXaf, this.toOrange, await this.room(tx));
    // The refund is booked even when it cannot leave: the shop's money is not frozen with it.
    const disbursementId = reason ? null : await this.queue(tx, id, payer, amountXaf);
    await tx.refund.create({
      data: {
        id,
        orderId: order.id,
        storeId: order.storeId,
        cause,
        originId,
        operationId,
        whole,
        booksXaf,
        amountXaf,
        status: reason ? 'WAITING_OWNER' : 'QUEUED',
        reason,
        disbursementId,
      },
    });
    if (items.length > 0) await tx.refundItem.createMany({ data: items.map((item) => ({ refundId: id, ...item })) });
    const of = { orderId: order.id, storeId: order.storeId };
    await this.ledger.post(tx, {
      origin: { kind: 'REFUND_OWED', id },
      lines: [debit(taken, amountXaf, taken === 'SUSPENSE' ? { orderId: order.id } : of), credit('REFUNDS_PENDING', amountXaf, of)],
    });
    await this.audit.record(tx, {
      actorId: SYSTEM_ACTOR_ID,
      action: 'REFUND_CREATED',
      subjectType: 'Order',
      subjectId: order.id,
      after: { orderRef: order.ref, refundId: id, cause, amountXaf, ...(reason ? { reason } : {}) },
    });
  }

  private async queue(tx: Prisma.TransactionClient, refundId: string, { msisdn, operator }: Payer, amountXaf: number): Promise<string> {
    const queued = await this.disbursements.queue(tx, { kind: 'REFUND', originId: refundId, operator: payerOperator(msisdn, operator), msisdn, amountXaf });
    return queued.id;
  }

  /** The number that paid: the intent's, trustworthy only while the paid try is its latest. */
  private async payer(tx: Prisma.TransactionClient, operationId: string): Promise<Payer> {
    const { intent } = await tx.providerOperation.findUniqueOrThrow({
      where: { id: operationId },
      select: { intent: { select: { msisdn: true, operator: true, operations: { where: { kind: 'COLLECT' }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1, select: { id: true } } } } },
    });
    if (!intent) throw new Error(`Operation ${operationId} has no intent`);
    return { msisdn: intent.msisdn, operator: intent.operator, lastTry: intent.operations[0]?.id === operationId };
  }
}
