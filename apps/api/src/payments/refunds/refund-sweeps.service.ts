import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CRON_LOCK, type CronRun, withCronLock } from '../../common/cron-lock.js';
import { ErrorReporter } from '../../common/reporting/error-reporter.js';
import { outcomesOf } from '../../disputes/public/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { Refunds } from './refunds.service.js';

/** The job's name in the scheduler. */
export const REFUNDS_JOB = 'refunds';
/** Rows of a work list read at a time. */
const PAGE = 200;
/** Two instances fire a run a few seconds apart at most: the late one finds the lock taken. */
const MIN_HOLD_MS = 5_000;
/** A refund waiting or failed is told to the owner again after this long. */
const ALERT_AGAIN_MS = 24 * 3_600_000;

/**
 * Every minute (story 08-07): sends those that waited for `REFUND_TO_ORANGE` or for room under the
 * day's limit (first and oldest first: none newer takes the room of one still waiting for it), starts
 * the refunds due, and tells the owner of the ones waiting or failed. The work lists are read without lock, by id, page
 * by page; each case has its own transaction, and one that fails is reported and does not stop the rest.
 */
@Injectable()
export class RefundSweeps {
  private readonly logger = new Logger(RefundSweeps.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly refunds: Refunds,
    private readonly reporter: ErrorReporter,
  ) {}

  // Not scheduled in tests, as the release: every e2e app would refund the shared database's orders.
  @Cron('20 * * * * *', { name: REFUNDS_JOB, disabled: process.env.NODE_ENV === 'test' })
  async run(): Promise<CronRun<number> | { status: 'failed' }> {
    try {
      return await withCronLock(this.prisma, CRON_LOCK.REFUNDS, () => this.sweep(), { minHoldMs: MIN_HOLD_MS });
    } catch (error) {
      // `withCronLock` reported it; the next run goes through them all again.
      this.logger.error(`Refunds failed: ${error instanceof Error ? error.name : typeof error}`);
      return { status: 'failed' };
    }
  }

  /** One pass. Answers how many refunds it started. `now`: when the alerts are counted from. */
  async sweep(now: Date = new Date()): Promise<number> {
    await this.sendWaiting();
    const started = (await this.fromDisputes()) + (await this.fromSetAside());
    await this.alert(now);
    if (started > 0) this.logger.log(`Refunds started: ${started}`);
    return started;
  }

  /** Our own work list, the escrows still open with no refund booked: no date limit forgets a dispute. */
  private async fromDisputes(): Promise<number> {
    let started = 0;
    let after: string | undefined;
    for (;;) {
      const page = await this.prisma.orderEscrow.findMany({
        where: { closedAt: null, refundBookedAt: null, ...(after ? { orderId: { gt: after } } : {}) },
        orderBy: { orderId: 'asc' },
        take: PAGE,
        select: { orderId: true, operationId: true },
      });
      const outcomes = await outcomesOf(this.prisma, page.map((escrow) => escrow.orderId));
      for (const { orderId, operationId } of page) {
        if (!outcomes.get(orderId)?.some((settled) => settled.outcome !== 'NO_REFUND')) continue;
        if (await this.attempt(() => this.refunds.fromDispute(orderId), orderId, operationId)) started++;
      }
      after = page.at(-1)?.orderId;
      if (page.length < PAGE) return started;
    }
  }

  /** The successful collections that paid nothing and have no refund. */
  private async fromSetAside(): Promise<number> {
    let started = 0;
    let after: string | undefined;
    for (;;) {
      const page = await this.prisma.providerOperation.findMany({
        where: { kind: 'COLLECT', state: 'SUCCEEDED', orderOutcome: { not: null }, NOT: { orderOutcome: 'PAID' }, refunds: { none: {} }, ...(after ? { id: { gt: after } } : {}) },
        orderBy: { id: 'asc' },
        take: PAGE,
        select: { id: true, intent: { select: { orderId: true } } },
      });
      for (const { id, intent } of page) {
        if (await this.attempt(() => this.refunds.fromSetAside(id), intent!.orderId, id)) started++;
      }
      after = page.at(-1)?.id;
      if (page.length < PAGE) return started;
    }
  }

  private async sendWaiting(): Promise<void> {
    const reasons = this.refunds.toOrange ? ['DAILY_LIMIT', 'ORANGE_NUMBER'] : ['DAILY_LIMIT'];
    const waiting = await this.prisma.refund.findMany({ where: { status: 'WAITING_OWNER', reason: { in: reasons } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true, orderId: true, operationId: true } });
    for (const { id, orderId, operationId } of waiting) await this.attempt(() => this.refunds.sendWaiting(id), orderId, operationId);
  }

  private async attempt(start: () => Promise<boolean>, orderId: string, operationId: string): Promise<boolean> {
    try {
      return await start();
    } catch (error) {
      this.reporter.capture(error, { source: 'payment', errorCode: 'REFUND_FAILED_TO_START', orderId, operationId });
      this.logger.error(`Refund of order ${orderId} not started: ${error instanceof Error ? error.name : typeof error}`);
      return false;
    }
  }

  /**
   * 08-14 tells nobody of a refused sending, and a waiting refund has none: one report for each, then
   * one a day until it moves. The conditional write says who reports it.
   */
  private async alert(now: Date): Promise<void> {
    const due = { OR: [{ alertedAt: null }, { alertedAt: { lte: new Date(now.getTime() - ALERT_AGAIN_MS) } }] };
    const refunds = await this.prisma.refund.findMany({ where: { status: { in: ['WAITING_OWNER', 'FAILED'] }, ...due }, select: { id: true, status: true, reason: true, disbursementId: true } });
    for (const { id, status, reason, disbursementId } of refunds) {
      const { count } = await this.prisma.refund.updateMany({ where: { id, status, ...due }, data: { alertedAt: now } });
      if (count !== 1) continue;
      this.logger.warn(`Refund ${id} ${status}: ${reason}`);
      this.reporter.capture(new Error('REFUND_WAITING'), { source: 'payment', errorCode: 'REFUND_WAITING', refundId: id, step: `${status}:${reason}`, ...(disbursementId ? { disbursementId } : {}) });
    }
  }
}
