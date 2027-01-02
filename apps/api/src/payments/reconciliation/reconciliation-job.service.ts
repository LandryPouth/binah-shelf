import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CRON_LOCK, type CronRun, withCronLock } from '../../common/cron-lock.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { type Clock, DATABASE_CLOCK, type Night, Reconciliation } from './reconciliation.service.js';

/** The job's name in the scheduler. */
export const RECONCILIATION_JOB = 'reconciliation';
/** Two instances fire a run a few seconds apart at most: the late one finds the lock taken. */
const MIN_HOLD_MS = 5_000;

/**
 * The night's comparison (story 08-09): at 02:00 in Douala, then each hour until 08:00 while the
 * night has no verdict. With the simulated provider it does nothing: its balance is invented.
 */
@Injectable()
export class ReconciliationJob {
  private readonly logger = new Logger(ReconciliationJob.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly reconciliation: Reconciliation,
  ) {}

  /** The database's time, as it is; a test sets it to add its own offset. */
  clock: Clock = DATABASE_CLOCK;

  // Not scheduled in tests, as the other jobs: every e2e app would compare the shared database.
  @Cron('0 0 2-8 * * *', { name: RECONCILIATION_JOB, timeZone: 'Africa/Douala', disabled: process.env.NODE_ENV === 'test' })
  async run(): Promise<CronRun<Night> | { status: 'failed' }> {
    if (this.reconciliation.simulated) return { status: 'skipped' };
    try {
      return await withCronLock(this.prisma, CRON_LOCK.RECONCILIATION, () => this.reconciliation.night(this.clock), { minHoldMs: MIN_HOLD_MS });
    } catch (error) {
      // `withCronLock` reported it; the next hour takes the night.
      this.logger.error(`Comparison of the night failed: ${error instanceof Error ? error.name : typeof error}`);
      return { status: 'failed' };
    }
  }
}
