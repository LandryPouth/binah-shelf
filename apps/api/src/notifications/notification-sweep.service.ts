import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CRON_LOCK, reportCronError, withCronLock, type CronRun } from '../common/cron-lock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from './notifications.service.js';

export const NOTIFICATION_SWEEP_JOB = 'notification-sweep';

/**
 * Every minute (story 11-01): the outbox rows still QUEUED a minute after they were written (the
 * API stopped between the commit and the send) are sent, so a message is never lost. One instance
 * sweeps at a time (story 14-04); a row is sent once whoever sends it (`NotificationsService.deliver`).
 */
@Injectable()
export class NotificationSweep {
  private readonly logger = new Logger(NotificationSweep.name);

  constructor(
    private readonly notifications: NotificationsService,
    private readonly prisma: PrismaService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE, { name: NOTIFICATION_SWEEP_JOB })
  async run(): Promise<CronRun<void> | { status: 'failed' }> {
    try {
      return await withCronLock(
        this.prisma,
        CRON_LOCK.NOTIFICATION_SWEEP,
        async () => {
          const sent = await this.notifications.sweep();
          if (sent > 0) this.logger.log(`Queued notifications delivered: ${sent}`);
        },
        { timeoutMs: 50_000, minHoldMs: 5_000 },
      );
    } catch (error) {
      reportCronError(error, CRON_LOCK.NOTIFICATION_SWEEP);
      this.logger.error(`Notification sweep failed: ${error instanceof Error ? error.message : String(error)}`);
      return { status: 'failed' };
    }
  }
}
