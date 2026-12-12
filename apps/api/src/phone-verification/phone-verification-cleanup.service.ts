import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CRON_LOCK, withCronLock } from '../common/cron-lock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { purgeCutoffs } from './code-rules.js';

/** The job's name in the scheduler, so a test can see it is registered. */
export const PHONE_VERIFICATION_CLEANUP_JOB = 'phone-verification-cleanup';

/** WhatsApp webhook events (story 03-06) are kept 3 days. */
const WHATSAPP_EVENTS_KEPT_MS = 3 * 24 * 3600_000;

/**
 * Once a day, deletes the codes nothing reads any more: unverified ones older than 24 h (the
 * limits read the last hour, the callback the last 24 h) and verifications older than the 30
 * days an application may use them. A number is personal data: it is not kept longer.
 * Also deletes the WhatsApp webhook's events older than 3 days (story 03-06).
 * Idempotent, so two instances running it at once only delete twice nothing; still, one instance
 * runs it at a time (story 14-04).
 */
@Injectable()
export class PhoneVerificationCleanup {
  private readonly logger = new Logger(PhoneVerificationCleanup.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: PHONE_VERIFICATION_CLEANUP_JOB })
  async run(): Promise<void> {
    await withCronLock(this.prisma, CRON_LOCK.PHONE_VERIFICATION_CLEANUP, async () => {
      const { codes, events } = await this.purge();
      this.logger.log(`Phone codes purged: ${codes}; WhatsApp events purged: ${events}`);
    });
  }

  async purge(now = new Date()): Promise<{ codes: number; events: number }> {
    const { unverifiedBefore, verifiedBefore } = purgeCutoffs(now);
    const { count } = await this.prisma.phoneVerification.deleteMany({
      where: {
        OR: [
          { verifiedAt: null, createdAt: { lt: unverifiedBefore } },
          { verifiedAt: { lt: verifiedBefore } },
        ],
      },
    });
    // The webhook's replay guard: older events change nothing anyway (24 h window, Meta retries 36 h).
    const events = await this.prisma.whatsAppEvent.deleteMany({
      where: { receivedAt: { lt: new Date(now.getTime() - WHATSAPP_EVENTS_KEPT_MS) } },
    });
    return { codes: count, events: events.count };
  }
}
