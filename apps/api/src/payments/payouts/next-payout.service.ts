import { Injectable } from '@nestjs/common';
import { balanceOf } from '../../ledger/public/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ownApprovedOrSuspendedShop, ownShop } from '../../shops/public/index.js';
import { databaseNow } from '../database-clock.js';
import { maskedNumber, payableNumberNow } from '../payout-number.js';
import type { NextPayoutDto } from './next-payout.dto.js';
import { PayoutBatch, UNFINISHED_PAYOUT } from './payout-batch.service.js';
import { doualaDay, nextPayoutAt, PAYOUT_MAX_XAF, payoutState } from './payout-rule.js';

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
    const [shop, availableXaf, unfinished, latest, ended, payable, scheduled, paused] = await Promise.all([
      ownShop(db, userId),
      balanceOf(db, 'SHOP_AVAILABLE', { storeId }),
      db.payout.findFirst({ where: { storeId, status: { in: [...UNFINISHED_PAYOUT] } }, select: { status: true, amountXaf: true, ...byNumber } }),
      db.payout.findFirst({ where: { storeId }, orderBy: { day: 'desc' }, select: { day: true, status: true, reason: true, payoutNumberId: true, numberClearedAt: true } }),
      db.payout.findFirst({ where: { storeId, status: { in: ['PAID', 'FAILED'] } }, orderBy: { endedAt: 'desc' }, select: { amountXaf: true, paidXaf: true, status: true, endedAt: true } }),
      payableNumberNow(db, storeId),
      db.payoutNumber.findFirst({ where: { storeId, status: 'SCHEDULED', activeFrom: { gt: now } }, select: { msisdn: true, activeFrom: true } }),
      this.batch.paused(),
    ]);
    const refused = latest?.status === 'FAILED' && latest.reason === 'BAD_NUMBER' && !latest.numberClearedAt && latest.payoutNumberId === payable?.payoutNumberId;
    const state = payoutState({
      sending: unfinished?.status === 'QUEUED',
      checking: unfinished?.status === 'HELD' || unfinished?.status === 'UNKNOWN',
      suspended: !shop.approved,
      availableXaf,
      refused,
      payable: payable !== null,
      scheduled: scheduled !== null,
      paused,
    });
    const underWay = state === 'SENDING' || state === 'CHECKING';
    const msisdn = underWay ? unfinished?.payoutNumber.msisdn : state === 'NUMBER_LATER' ? scheduled?.msisdn : payable?.msisdn;
    const paidToday = latest?.day.toISOString().slice(0, 10) === doualaDay(now);
    return {
      availableXaf,
      state,
      amountXaf: underWay ? unfinished!.amountXaf : state === 'PLANNED' ? Math.min(availableXaf, PAYOUT_MAX_XAF) : null,
      at: state === 'PLANNED' ? nextPayoutAt(now, paidToday).toISOString() : state === 'NUMBER_LATER' ? scheduled!.activeFrom!.toISOString() : null,
      numberMasked: msisdn ? maskedNumber(msisdn) : null,
      last: ended ? { amountXaf: ended.amountXaf, paidXaf: ended.paidXaf, status: ended.status as 'PAID' | 'FAILED', at: ended.endedAt!.toISOString() } : null,
    };
  }
}
