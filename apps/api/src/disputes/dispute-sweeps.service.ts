import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CRON_LOCK, type CronRun, withCronLock } from '../common/cron-lock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { DisputesService } from './disputes.service.js';

export const DISPUTE_ESCALATION_JOB = 'dispute-escalation';

/**
 * Every hour (rule R4, story 09-04): a dispute the shop left unanswered 48 h after the opening, or
 * still unsettled 3 days after it, goes to Binah Shelf (« Système »). Once across instances (story
 * 14-04's lock). The owner's queue and decision are story 09-05's.
 */
@Injectable()
export class DisputeSweeps {
  constructor(
    private readonly prisma: PrismaService,
    private readonly disputes: DisputesService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR, { name: DISPUTE_ESCALATION_JOB })
  async escalation(): Promise<CronRun<number> | { status: 'failed' }> {
    try {
      return await withCronLock(this.prisma, CRON_LOCK.DISPUTE_ESCALATION_SWEEP, () => this.disputes.escalateDue());
    } catch {
      // `withCronLock` has already reported it (once, with the run's id).
      return { status: 'failed' };
    }
  }

  /** The sweep under its lock, as the hourly run takes it. */
  run(now?: Date, hold: { minHoldMs?: number } = {}): Promise<CronRun<number>> {
    return withCronLock(this.prisma, CRON_LOCK.DISPUTE_ESCALATION_SWEEP, () => this.disputes.escalateDue(now), hold);
  }
}
