import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import { purgeCutoffs } from './code-rules.js';

/** The job's name in the scheduler, so a test can see it is registered. */
export const PHONE_VERIFICATION_CLEANUP_JOB = 'phone-verification-cleanup';

/**
 * Once a day, deletes the codes nothing reads any more: unverified ones older than 24 h (the
 * limits read the last hour, the callback the last 24 h) and verifications older than the 30
 * days an application may use them. A number is personal data: it is not kept longer.
 * Idempotent, so two instances running it at once only delete twice nothing.
 */
@Injectable()
export class PhoneVerificationCleanup {
  private readonly logger = new Logger(PhoneVerificationCleanup.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: PHONE_VERIFICATION_CLEANUP_JOB })
  async run(): Promise<void> {
    const { codes } = await this.purge();
    this.logger.log(`Phone codes purged: ${codes}`);
  }

  async purge(now = new Date()): Promise<{ codes: number }> {
    const { unverifiedBefore, verifiedBefore } = purgeCutoffs(now);
    const { count } = await this.prisma.phoneVerification.deleteMany({
      where: {
        OR: [
          { verifiedAt: null, createdAt: { lt: unverifiedBefore } },
          { verifiedAt: { lt: verifiedBefore } },
        ],
      },
    });
    return { codes: count };
  }
}
