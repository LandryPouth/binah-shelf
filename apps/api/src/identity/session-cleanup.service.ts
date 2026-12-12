import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CRON_LOCK, withCronLock } from '../common/cron-lock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  REFRESH_TOKEN_TTL_SECONDS,
  SESSION_RETENTION_DAYS,
} from './identity.config.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The job's name in the scheduler, so a test can see it is registered. */
export const SESSION_CLEANUP_JOB = 'session-cleanup';

/**
 * Once a day, deletes the sessions that ended more than 30 days ago: revoked (signed
 * out, or a stolen token), past their absolute end, or idle until their last refresh
 * token expired. Their refresh tokens go with them (cascade). The spent tokens of a
 * session that lives on are kept: a replayed spent token is recognised as a reuse (the
 * session is revoked) only while its row exists, so they go with their session. A
 * device refreshing every 15 minutes keeps about 100 rows a day, for at most the
 * session's 180 days. Idempotent, so two instances running it at once only delete
 * twice nothing; still, one instance runs it at a time (story 14-04).
 */
@Injectable()
export class SessionCleanup {
  private readonly logger = new Logger(SessionCleanup.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: SESSION_CLEANUP_JOB })
  async run(): Promise<void> {
    await withCronLock(this.prisma, CRON_LOCK.SESSION_CLEANUP, async () => {
      const { sessions } = await this.purge();
      this.logger.log(`Sessions purged: ${sessions}`);
    });
  }

  async purge(now = new Date()): Promise<{ sessions: number }> {
    const cutoff = new Date(now.getTime() - SESSION_RETENTION_DAYS * DAY_MS);
    // A session's newest token dies REFRESH_TOKEN_TTL after its last use.
    const idleCutoff = new Date(
      cutoff.getTime() - REFRESH_TOKEN_TTL_SECONDS * 1000,
    );
    const sessions = await this.prisma.session.deleteMany({
      where: {
        OR: [
          { revokedAt: { lt: cutoff } },
          { expiresAt: { lt: cutoff } },
          { lastUsedAt: { lt: idleCutoff } },
        ],
      },
    });
    return { sessions: sessions.count };
  }
}
