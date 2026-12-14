import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CRON_LOCK, withCronLock } from '../common/cron-lock.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** The job's name in the scheduler, so a test can see it is registered. */
export const META_WEBHOOK_CLEANUP_JOB = 'meta-webhook-cleanup';

/** The webhook's replay rows are kept 3 days: Meta retries for 36 h, statuses count for 24 h. */
export const WHATSAPP_EVENTS_KEPT_MS = 3 * 24 * 3600_000;

/**
 * Once a day, deletes the webhook's replay rows older than 3 days (story 03-06; owned by the
 * webhook since story 11-02, which reads them for every domain). Idempotent; one instance runs it
 * at a time.
 */
@Injectable()
export class MetaWebhookCleanup {
  private readonly logger = new Logger(MetaWebhookCleanup.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: META_WEBHOOK_CLEANUP_JOB })
  async run(): Promise<void> {
    await withCronLock(this.prisma, CRON_LOCK.META_WEBHOOK_CLEANUP, async () => {
      this.logger.log(`WhatsApp events purged: ${await this.purge()}`);
    });
  }

  async purge(now = new Date()): Promise<number> {
    const { count } = await this.prisma.whatsAppEvent.deleteMany({
      where: { receivedAt: { lt: new Date(now.getTime() - WHATSAPP_EVENTS_KEPT_MS) } },
    });
    return count;
  }
}
