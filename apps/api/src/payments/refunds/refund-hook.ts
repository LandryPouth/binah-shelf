import { Injectable } from '@nestjs/common';
import { AuditService, SYSTEM_ACTOR_ID } from '../../audit/public/index.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { credit, debit, Ledger } from '../../ledger/public/index.js';
import { NotificationsService } from '../../notifications/public/index.js';
import { lockEscrowFacts } from '../../orders/public/index.js';
import { databaseNow } from '../database-clock.js';
import type { DisbursementHook, DisbursementOutcome } from '../disbursements/disbursement-hooks.js';

/**
 * What a refund's disbursement asks and becomes (hook of kind `REFUND`, story 08-14's contract),
 * inside its transaction, under its disbursement's lock.
 */
@Injectable()
export class RefundHook implements DisbursementHook {
  constructor(
    private readonly audit: AuditService,
    private readonly ledger: Ledger,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Money may leave only for a refund still queued, through its current disbursement, for exactly what
   * it still owes, and while the ledger owes it too: `REFUNDS_PENDING` of the order is what its refunds
   * still owe, read in one statement. Reads only, no lock.
   */
  async maySend(tx: Prisma.TransactionClient, { id, originId, amountXaf }: { id: string; originId: string; amountXaf: number }): Promise<boolean> {
    const refund = await tx.refund.findUnique({ where: { id: originId }, select: { orderId: true, status: true, disbursementId: true, amountXaf: true, paidXaf: true } });
    if (refund?.status !== 'QUEUED' || refund.disbursementId !== id || amountXaf !== refund.amountXaf - refund.paidXaf) return false;
    const [row] = await tx.$queryRaw<{ booked: bigint; owed: bigint }[]>`
      SELECT
        (SELECT COALESCE(-sum("amountXaf"), 0) FROM "LedgerEntry" WHERE "account" = 'REFUNDS_PENDING' AND "orderId" = ${refund.orderId}::uuid)::bigint AS "booked",
        (SELECT COALESCE(sum("amountXaf" - "paidXaf"), 0) FROM "Refund" WHERE "orderId" = ${refund.orderId}::uuid AND "status" <> 'CLOSED')::bigint AS "owed"`;
    return row !== undefined && row.booked === row.owed;
  }

  /**
   * Order, then refund. What does not match the refund (another disbursement, another amount, a
   * refund already final) throws: nothing of the disbursement's end is written.
   */
  async settled(tx: Prisma.TransactionClient, outcome: DisbursementOutcome): Promise<void> {
    const found = await tx.refund.findUnique({ where: { id: outcome.originId }, select: { orderId: true } });
    const order = found ? await lockEscrowFacts(tx, found.orderId) : null;
    if (!order) throw new Error(`Disbursement ${outcome.id} names no refund`);
    const refund = await tx.refund.findUniqueOrThrow({ where: { id: outcome.originId } });
    const owedXaf = refund.amountXaf - refund.paidXaf;
    if (refund.disbursementId !== outcome.id || (refund.status !== 'QUEUED' && refund.status !== 'HELD') || outcome.amountXaf !== owedXaf) {
      throw new Error(`Disbursement ${outcome.id} is not what refund ${refund.id} waits for`);
    }
    const where = { id: refund.id };
    if (outcome.outcome === 'held') {
      await tx.refund.update({ where, data: { status: 'HELD', reason: outcome.reason } });
      return;
    }
    const sentXaf = outcome.outcome === 'paid' ? owedXaf : outcome.paidXaf;
    if (sentXaf > 0) {
      const of = { orderId: order.id, storeId: order.storeId };
      await this.ledger.post(tx, { origin: { kind: 'REFUND_SETTLED', id: outcome.id }, lines: [debit('REFUNDS_PENDING', sentXaf, of), credit('PROVIDER_CASH', sentXaf)] });
    }
    const paid = outcome.outcome === 'paid';
    await tx.refund.update({
      where,
      data: {
        status: paid ? 'PAID' : 'FAILED',
        reason: outcome.outcome === 'failed' ? outcome.reason : null,
        paidXaf: refund.paidXaf + sentXaf,
        settledAt: paid ? await databaseNow(tx) : null,
        // A failure is told to the owner at once, whatever was told before.
        alertedAt: null,
      },
    });
    await this.audit.record(tx, {
      actorId: SYSTEM_ACTOR_ID,
      action: paid ? 'REFUND_SENT' : 'REFUND_FAILED',
      subjectType: 'Order',
      subjectId: order.id,
      after: { orderRef: order.ref, refundId: refund.id, cause: refund.cause, amountXaf: paid ? sentXaf : owedXaf - sentXaf, ...(outcome.outcome === 'failed' ? { reason: outcome.reason } : {}) },
    });
    // Delivered by the outbox's sweep: this transaction is the disbursement's.
    if (paid) await this.notifications.notify(tx, { userId: order.buyerId, kind: 'REFUND_SENT', ref: { type: 'Refund', id: refund.id } });
  }
}
