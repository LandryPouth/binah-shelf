import { Injectable } from '@nestjs/common';
import { AuditService, SYSTEM_ACTOR_ID } from '../../audit/public/index.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { NotificationKind } from '../../generated/prisma/enums.js';
import { credit, debit, Ledger } from '../../ledger/public/index.js';
import { NotificationsService } from '../../notifications/public/index.js';
import { shopContacts } from '../../shops/public/index.js';
import { databaseNow } from '../database-clock.js';
import type { DisbursementHook, DisbursementOutcome } from '../disbursements/disbursement-hooks.js';
import { payableNumberNow } from '../payout-number.js';

export const PAYOUT_SENT = 'PAYOUT_SENT';
export const PAYOUT_FAILED = 'PAYOUT_FAILED';
export const PAYOUT_HELD = 'PAYOUT_HELD';

/**
 * The hook of kind `SHOP` (story 08-06), run by 08-14 inside its own transaction, under the
 * disbursement's lock. `maySend` reads and takes no lock: money leaves only for a payout still
 * queued, to the number the shop may be paid on now, the same row and the same digits. `settled` locks
 * the payout, writes what MMGate confirmed and books it under the disbursement's id: nothing else,
 * and nothing at all when the disbursement or an amount is not the payout's.
 */
@Injectable()
export class PayoutHook implements DisbursementHook {
  constructor(
    private readonly ledger: Ledger,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async maySend(tx: Prisma.TransactionClient, { id, originId, msisdn, amountXaf }: { id: string; originId: string; msisdn: string; amountXaf: number }): Promise<boolean> {
    const payout = await tx.payout.findUnique({ where: { id: originId }, select: { status: true, disbursementId: true, storeId: true, payoutNumberId: true, amountXaf: true } });
    if (!payout || payout.status !== 'QUEUED' || payout.disbursementId !== id || payout.amountXaf !== amountXaf) return false;
    const payable = await payableNumberNow(tx, payout.storeId);
    return payable?.payoutNumberId === payout.payoutNumberId && payable.msisdn === msisdn;
  }

  async settled(tx: Prisma.TransactionClient, outcome: DisbursementOutcome): Promise<void> {
    await tx.$queryRaw`SELECT "id" FROM "Payout" WHERE "id" = ${outcome.originId}::uuid FOR UPDATE`;
    const payout = await tx.payout.findUnique({ where: { id: outcome.originId }, select: { id: true, storeId: true, disbursementId: true, amountXaf: true, status: true, reason: true } });
    const { id: disbursementId, amountXaf, paidXaf, unpaidXaf } = outcome;
    // Thrown: 08-14 writes nothing of the end, reports it and asks again.
    if (!payout || payout.disbursementId !== disbursementId || payout.amountXaf !== amountXaf || paidXaf + unpaidXaf !== amountXaf)
      throw new Error(`Disbursement ${disbursementId}: not the one of its payout`);
    if (payout.status === 'PAID' || payout.status === 'FAILED') throw new Error(`Payout ${payout.id}: already ${payout.status}`);
    const { storeId } = payout;

    if (outcome.outcome === 'held') {
      const status = outcome.reason === 'UNKNOWN' ? 'UNKNOWN' : 'HELD';
      const reason = status === 'HELD' ? outcome.reason : null;
      // Said again by 08-14: nothing new to write.
      if (payout.status === status && payout.reason === reason) return;
      await tx.payout.update({ where: { id: payout.id }, data: { status, reason } });
      await this.journal(tx, PAYOUT_HELD, storeId, { payoutId: payout.id, amountXaf, paidXaf, cause: outcome.reason });
      return;
    }

    if (outcome.outcome === 'paid' && paidXaf !== amountXaf) throw new Error(`Disbursement ${disbursementId}: paid, but not in full`);
    const status = outcome.outcome === 'paid' ? 'PAID' : 'FAILED';
    const reason = outcome.outcome === 'failed' ? outcome.reason : null;
    await tx.payout.update({ where: { id: payout.id }, data: { status, reason, paidXaf, endedAt: await databaseNow(tx) } });
    // What left goes out of our cash; what did not is the shop's again. Each once per disbursement.
    if (paidXaf > 0)
      await this.ledger.post(tx, { origin: { kind: 'PAYOUT_SETTLED', id: disbursementId }, lines: [debit('PAYOUT_IN_FLIGHT', paidXaf, { storeId }), credit('PROVIDER_CASH', paidXaf)] });
    if (unpaidXaf > 0)
      await this.ledger.post(tx, { origin: { kind: 'PAYOUT_RETURNED', id: disbursementId }, lines: [debit('PAYOUT_IN_FLIGHT', unpaidXaf, { storeId }), credit('SHOP_AVAILABLE', unpaidXaf, { storeId })] });
    if (paidXaf > 0) await this.tellShop(tx, 'PAYOUT_SENT', storeId, payout.id);
    if (reason === 'BAD_NUMBER') await this.tellShop(tx, 'PAYOUT_NUMBER_REFUSED', storeId, payout.id);
    await this.journal(tx, status === 'PAID' ? PAYOUT_SENT : PAYOUT_FAILED, storeId, { payoutId: payout.id, amountXaf, paidXaf, ...(reason ? { cause: reason } : {}) });
  }

  /** The outbox row, to the shop owner's account; the minute's sweep sends it. A deleted owner hears nothing. */
  private async tellShop(tx: Prisma.TransactionClient, kind: NotificationKind, storeId: string, payoutId: string): Promise<void> {
    const shop = (await shopContacts(tx, [storeId])).get(storeId);
    // `ownerEmail` is null once the account is deleted.
    if (shop?.ownerId && shop.ownerEmail) await this.notifications.notify(tx, { userId: shop.ownerId, kind, ref: { type: 'Payout', id: payoutId } });
  }

  /** On the shop, with ids, amounts and a code: never a number. */
  private journal(tx: Prisma.TransactionClient, action: string, storeId: string, after: Record<string, string | number>): Promise<unknown> {
    return this.audit.record(tx, { actorId: SYSTEM_ACTOR_ID, action, subjectType: 'Store', subjectId: storeId, after });
  }
}
