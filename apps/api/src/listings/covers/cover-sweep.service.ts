import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CRON_LOCK, reportCronError, withCronLock, type CronRun } from '../../common/cron-lock.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CoverCandidates } from './cover-candidates.service.js';

export const COVER_SWEEP_JOB = 'cover-sweep';

/**
 * Every minute (story 15-08): the covers left queued (a restart, another instance, the budget
 * spent), the held covers of ISBNs published with the box kept (a Cloudinary failure, a cover
 * fetched after the publish), the images held 7 days with no published copy, the claims of a
 * worker that stopped. One instance sweeps at a time (story 14-04).
 */
@Injectable()
export class CoverSweep {
  private readonly logger = new Logger(CoverSweep.name);

  constructor(
    private readonly candidates: CoverCandidates,
    private readonly prisma: PrismaService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE, { name: COVER_SWEEP_JOB })
  async run(now = new Date()): Promise<CronRun<void> | { status: 'failed' }> {
    try {
      return await withCronLock(
        this.prisma,
        CRON_LOCK.COVER_FETCH,
        async () => {
          const { fetched, promoted, dropped } = await this.candidates.sweep(now);
          if (fetched + promoted + dropped > 0) this.logger.log(`Covers: ${fetched} fetched, ${promoted} promoted, ${dropped} dropped`);
        },
        // Up to 10 fetches of 60 s: past the minute, the next run finds the lock taken and skips.
        { timeoutMs: 15 * 60_000, minHoldMs: 5_000 },
      );
    } catch (error) {
      reportCronError(error, CRON_LOCK.COVER_FETCH);
      this.logger.error(`Cover sweep failed: ${error instanceof Error ? error.message : String(error)}`);
      return { status: 'failed' };
    }
  }
}
