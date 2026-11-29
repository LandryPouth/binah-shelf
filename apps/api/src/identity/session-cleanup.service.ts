import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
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
 * token expired. Their refresh tokens go with them (cascade). In the sessions that live
 * on, it deletes the refresh tokens expired more than 30 days ago: a device refreshing
 * every 15 minutes leaves about 100 spent rows a day, and an expired token is refused
 * whether its row is there or not. Idempotent, so two instances running it at once only
 * delete twice nothing.
 */
@Injectable()
export class SessionCleanup {
  private readonly logger = new Logger(SessionCleanup.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: SESSION_CLEANUP_JOB })
  async run(): Promise<void> {
    const { sessions, tokens } = await this.purge();
    this.logger.log(`Sessions purged: ${sessions}, refresh tokens purged: ${tokens}`);
  }

  async purge(now = new Date()): Promise<{ sessions: number; tokens: number }> {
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
    const tokens = await this.prisma.refreshToken.deleteMany({
      where: { expiresAt: { lt: cutoff } },
    });
    return { sessions: sessions.count, tokens: tokens.count };
  }
}
