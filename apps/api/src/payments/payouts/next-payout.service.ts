import { Injectable } from '@nestjs/common';
import { balanceOf } from '../../ledger/public/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ownApprovedOrSuspendedShop, ownShop } from '../../shops/public/index.js';
import { databaseNow } from '../database-clock.js';
import { IN_PROGRESS, maskedNumber, payableNumberNow } from '../payout-number.js';
import type { NextPayoutDto } from './next-payout.dto.js';
import { PayoutBatch, UNFINISHED_PAYOUT } from './payout-batch.service.js';
import { doualaDay, nextPayoutAt, numberRefused, PAYOUT_MIN_XAF, payoutAmountXaf, payoutState } from './payout-rule.js';

/** « Prochain versement » (story 08-06): what leaves next for the session user's own shop, or why nothing does. Reads only. */
@Injectable()
export class NextPayout {
  constructor(
    private readonly prisma: PrismaService,
    private readonly batch: PayoutBatch,
  ) {}

  async read(userId: string): Promise<NextPayoutDto> {
    const db = this.prisma;
    const { id: storeId } = await ownApprovedOrSuspendedShop(db, userId);
    const now = await databaseNow(db);
    const byNumber = { payoutNumber: { select: { msisdn: true } } };
    const [shop, availableXaf, unfinished, latest, ended, payable, scheduled, unconfirmed, paused, stopped] = await Promise.all([
      ownShop(db, userId),
      balanceOf(db, 'SHOP_AVAILABLE', { storeId }),
      db.payout.findFirst({ where: { storeId, status: { in: [...UNFINISHED_PAYOUT] } }, select: { status: true, amountXaf: true, disbursement: { select: { status: true, operations: { where: { state: 'SUCCEEDED' }, select: { amountXaf: true } } } }, ...byNumber } }),
      db.payout.findFirst({ where: { storeId }, orderBy: { day: 'desc' }, select: { day: true, status: true, reason: true, numberClearedAt: true, ...byNumber } }),
      db.payout.findFirst({ where: { storeId, status: { in: ['PAID', 'FAILED'] } }, orderBy: { endedAt: 'desc' }, select: { amountXaf: true, paidXaf: true, status: true, endedAt: true } }),
      payableNumberNow(db, storeId),
      db.payoutNumber.findFirst({ where: { storeId, status: 'SCHEDULED', activeFrom: { gt: now } }, select: { msisdn: true, activeFrom: true } }),
      db.payoutNumber.findFirst({ where: { storeId, status: { in: IN_PROGRESS.filter((status) => status !== 'SCHEDULED') } }, select: { msisdn: true } }),
      this.batch.paused(),
      this.batch.sendingStopped(),
    ]);
    const capXaf = this.batch.capXaf();
    const refused = payable !== null && numberRefused(latest, payable.msisdn);
    // A change to the refused digits themselves replaces nothing.
    const replaces = <T extends { msisdn: string }>(row: T | null): T | null => (refused && row?.msisdn === payable.msisdn ? null : row);
    const coming = replaces(scheduled);
    const pending = replaces(unconfirmed);
    const state = payoutState({
      sending: unfinished?.status === 'QUEUED',
      // Handed over (`IN_PROGRESS`), it is on its way whatever stops the next ones.
      waiting: unfinished?.disbursement.status === 'QUEUED' && stopped,
      checking: unfinished?.status === 'HELD' || unfinished?.status === 'UNKNOWN',
      suspended: !shop.approved,
      availableXaf,
      refused,
      payable: payable !== null,
      scheduled: coming !== null,
      pending: pending !== null,
      paused: paused || capXaf < PAYOUT_MIN_XAF,
    });
    const underWay = state === 'SENDING' || state === 'WAITING' || state === 'CHECKING';
    const msisdn = underWay ? unfinished?.payoutNumber.msisdn : state === 'NUMBER_LATER' ? coming?.msisdn : state === 'NUMBER_PENDING' ? pending?.msisdn : payable?.msisdn;
    const paidToday = latest?.day.toISOString().slice(0, 10) === doualaDay(now);
    return {
      availableXaf,
      state,
      amountXaf: underWay ? unfinished!.amountXaf : state === 'PLANNED' ? payoutAmountXaf(availableXaf, capXaf) : null,
      sentXaf: underWay ? unfinished!.disbursement.operations.reduce((sum, operation) => sum + operation.amountXaf!, 0) : 0,
      at: state === 'PLANNED' ? nextPayoutAt(now, paidToday).toISOString() : state === 'NUMBER_LATER' ? coming!.activeFrom!.toISOString() : null,
      numberMasked: msisdn ? maskedNumber(msisdn) : null,
      last: ended ? { amountXaf: ended.amountXaf, paidXaf: ended.paidXaf, status: ended.status as 'PAID' | 'FAILED', at: ended.endedAt!.toISOString() } : null,
    };
  }
}
