import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CRON_LOCK, reportCronError, withCronLock, type CronRun } from '../common/cron-lock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StockHolds } from './stock-holds.service.js';

/** The job's name in the scheduler, so a test can see it is registered. */
export const STOCK_HOLD_SWEEP_JOB = 'stock-hold-sweep';
/** The least time one sweep keeps the lock (story 14-04): well below the minute between sweeps. */
export const STOCK_HOLD_SWEEP_MIN_HOLD_MS = 5_000;

/**
 * Every minute (story 05-02): the holds past their 15 minutes that nothing touched are expired, so
 * the seller's « Réservé » and the readers' availability catch up within a minute. Correctness never
 * waits on it: `reserve`, `convertToSale` and a correction expire a copy's overdue holds themselves.
 * One instance sweeps at a time (story 14-04): the others skip that minute.
 */
@Injectable()
export class StockHoldSweep {
  private readonly logger = new Logger(StockHoldSweep.name);

  constructor(
    private readonly holds: StockHolds,
    private readonly prisma: PrismaService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE, { name: STOCK_HOLD_SWEEP_JOB })
  async run(): Promise<CronRun<void> | { status: 'failed' }> {
    try {
      // Under the minute, so a slow sweep never overlaps the next one; held 5 s at least, so a late
      // instance's sweep of the same minute finds the lock taken and skips.
      return await withCronLock(
        this.prisma,
        CRON_LOCK.STOCK_HOLD_SWEEP,
        async () => {
          const ended = await this.holds.expireOverdue();
          if (ended > 0) this.logger.log(`Stock holds expired: ${ended}`);
        },
        { timeoutMs: 50_000, minHoldMs: STOCK_HOLD_SWEEP_MIN_HOLD_MS },
      );
    } catch (error) {
      // The next minute tries again; until then a touched copy still expires its own holds.
      // Reported once (story 14-01): a failure inside the lock already was, by `withCronLock`.
      reportCronError(error, CRON_LOCK.STOCK_HOLD_SWEEP);
      this.logger.error(`Stock hold sweep failed: ${error instanceof Error ? error.message : String(error)}`);
      return { status: 'failed' };
    }
  }
}
