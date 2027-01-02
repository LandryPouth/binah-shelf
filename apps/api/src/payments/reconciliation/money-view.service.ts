import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../../common/errors/api-error.js';
import type { Prisma, ReconciliationRun } from '../../generated/prisma/client.js';
import { owedByShops, type ShopCursor, shopBalances, totals } from '../../ledger/public/index.js';
import { shopLabels } from '../../shops/public/index.js';
import { databaseNow } from '../database-clock.js';
import { ownerShareXaf } from '../owner-share.js';
import { LATE_OUTCOMES } from '../refunds/refund-rule.js';
import type { MoneyComparedDto, MoneyCountsDto, MoneyRunDto, MoneyViewDto, ShopMoneyListDto } from './money-view.dto.js';
import { doualaDay, doualaHour, type Failure, gapsOf, LAST_TRY_HOUR, Reconciliation } from './reconciliation.service.js';

/** Shops of one page. */
export const SHOPS_PAGE = 50;

/** A night's row is written within minutes of 02:00 in Douala: by 05:00, an older one means the job did not run. */
const DUE_AFTER_MS = 3 * 3_600_000;

/** « Argent » (story 08-09): reads only, but for the comparison the owner asks for. */
@Injectable()
export class MoneyView {
  constructor(private readonly reconciliation: Reconciliation) {}

  /** The totals, the last run and the counts, all of one instant. */
  view(): Promise<MoneyViewDto> {
    return this.reconciliation.snapshot(async (tx) => {
      const now = await databaseNow(tx);
      const night = await tx.reconciliationRun.findFirst({ where: { kind: 'NIGHTLY' }, orderBy: { day: 'desc' } });
      const byHand = await tx.reconciliationRun.findFirst({ where: { kind: 'BY_HAND' }, orderBy: { createdAt: 'desc' } });
      const answered = await tx.reconciliationRun.findFirst({ where: { verdict: { not: null } }, orderBy: { updatedAt: 'desc' }, select: { updatedAt: true } });
      // A night with no verdict says nothing of the money: what the last one said stands, and the silence
      // is dated from the last answer before it, not from a comparison by hand made since.
      const failed = night && night.verdict === null ? night : null;
      const answeredNight = failed ? await tx.reconciliationRun.findFirst({ where: { kind: 'NIGHTLY', verdict: { not: null } }, orderBy: { day: 'desc' } }) : null;
      const answeredBefore = failed ? await tx.reconciliationRun.findFirst({ where: { verdict: { not: null }, updatedAt: { lt: failed.updatedAt } }, orderBy: { updatedAt: 'desc' }, select: { updatedAt: true } }) : null;
      const ledger = await totals(tx);
      const owed = await owedByShops(tx);
      return {
        simulated: this.reconciliation.simulated,
        night: night ? runOf(night, now) : null,
        byHand: byHand && (!night || byHand.updatedAt > night.updatedAt) ? runOf(byHand, now) : null,
        lastComparedAt: answered?.updatedAt ?? null,
        answeredNight: answeredNight ? runOf(answeredNight, now) : null,
        silentSince: answeredBefore?.updatedAt ?? null,
        totals: {
          heldXaf: ledger.ESCROW_HELD,
          setAsideXaf: ledger.SUSPENSE,
          // The account's total is what is available less what is owed.
          availableXaf: ledger.SHOP_AVAILABLE + owed,
          owedByShopsXaf: owed,
          inFlightXaf: ledger.PAYOUT_IN_FLIGHT,
          refundsXaf: ledger.REFUNDS_PENDING,
          revenueXaf: ledger.PLATFORM_REVENUE,
          providerFeesXaf: ledger.PROVIDER_FEES,
          withdrawnXaf: ledger.OWNER_WITHDRAWN,
          yoursXaf: Math.max(0, ownerShareXaf(ledger, owed)),
        },
        counts: await counts(tx, now),
      };
    });
  }

  shops(after?: string): Promise<ShopMoneyListDto> {
    return this.reconciliation.snapshot(async (tx) => {
      const rows = await shopBalances(tx, after ? cursorOf(after) : null, SHOPS_PAGE + 1);
      const page = rows.slice(0, SHOPS_PAGE);
      const names = await shopLabels(tx, page.map((row) => row.storeId));
      const last = page.at(-1);
      return {
        shops: page.map(({ storeId, heldXaf, availableXaf, inFlightXaf }) => ({
          storeId,
          name: names.get(storeId)?.name ?? '',
          heldXaf,
          availableXaf: Math.max(0, availableXaf),
          owedXaf: Math.max(0, -availableXaf),
          inFlightXaf,
        })),
        nextCursor: rows.length > SHOPS_PAGE && last ? `${last.availableXaf}:${last.storeId}` : null,
      };
    });
  }

  /** « Comparer maintenant ». */
  async compare(): Promise<MoneyComparedDto> {
    const made = await this.reconciliation.byHand();
    if ('retryAt' in made)
      throw new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'RECONCILIATION_TOO_SOON', 'Une comparaison vient d’être faite. Réessayez dans une minute.', { retryAt: made.retryAt.toISOString() });
    return this.reconciliation.snapshot(async (tx) => ({ run: runOf(await tx.reconciliationRun.findUniqueOrThrow({ where: { id: made.id } }), await databaseNow(tx)) }));
  }
}

function cursorOf(after: string): ShopCursor {
  const [available, storeId] = after.split(':') as [string, string];
  return { availableXaf: BigInt(available), storeId };
}

const francs = (value: bigint | null) => (value === null ? null : Number(value));

function runOf(run: ReconciliationRun, now: Date): MoneyRunDto {
  const gaps = gapsOf(run.gaps);
  return {
    at: run.updatedAt,
    verdict: run.verdict,
    failure: run.failure as Failure | null,
    final: run.failure !== null && (run.day < doualaDay(now) || doualaHour(now) >= LAST_TRY_HOUR),
    stale: run.kind === 'NIGHTLY' && run.day < doualaDay(new Date(now.getTime() - DUE_AFTER_MS)),
    soldeXaf: francs(run.soldeXaf),
    cashXaf: francs(run.cashXaf),
    paidNotBookedXaf: francs(run.paidNotBookedXaf),
    inFlightOutXaf: francs(run.inFlightOutXaf),
    inFlightInXaf: francs(run.inFlightInXaf),
    feeMaxXaf: francs(run.feeMaxXaf),
    differenceXaf: francs(run.differenceXaf),
    unbooked: gaps.unbooked.count,
    stray: gaps.stray.count,
    payouts: gaps.payouts.count,
  };
}

/** What waits on the owner. An Orange code nobody dialed is not « to check » (08-17 sets them apart). */
async function counts(tx: Prisma.TransactionClient, now: Date): Promise<MoneyCountsDto> {
  const hourAgo = new Date(now.getTime() - 3_600_000);
  const [check] = await tx.$queryRaw<{ count: bigint }[]>`
    SELECT count(*) AS "count" FROM "ProviderOperation" o JOIN "PaymentIntent" i ON i."id" = o."intentId"
    WHERE o."kind" = 'COLLECT' AND (
      (o."state" = 'UNKNOWN' AND o."createdAt" < ${hourAgo})
      OR (o."state" = 'REQUIRES_REVIEW' AND NOT (i."operator" = 'ORANGE' AND COALESCE(o."raw"->>'kind', '') = 'pending')))`;
  // The first of this month in Douala, as the instant it began.
  const month = new Date(Date.parse(`${doualaDay(now).toISOString().slice(0, 7)}-01T00:00:00.000Z`) - 3_600_000);
  return {
    sendingsWaiting: await tx.disbursement.count({ where: { status: { in: ['HELD', 'UNKNOWN'] } } }),
    operationsToCheck: Number(check!.count),
    latePayments: await tx.providerOperation.count({ where: { kind: 'COLLECT', state: 'SUCCEEDED', orderOutcome: { in: LATE_OUTCOMES }, settledAt: { gte: month } } }),
  };
}
