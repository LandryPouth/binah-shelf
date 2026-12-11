import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service.js';
import { runWithRequestContext } from './logging/request-context.js';

/**
 * The first key of the scheduled jobs' advisory locks (two-key form): its own space, never another
 * lock's (the holds' is 502, the shelf's 606, the cart's 701; the one-key `hashtext(…)` locks of
 * phone verification, tokens and webhooks live in Postgres' one-key space, which never overlaps the
 * two-key one). The second key is the job's, from `CRON_LOCK`.
 */
export const CRON_LOCK_CLASS = 801;

/** One stable second key per scheduled job: arbitrary, but never reused for another job. */
export const CRON_LOCK = {
  STOCK_HOLD_SWEEP: 1,
  SESSION_CLEANUP: 2,
  PHOTO_CLEANUP: 3,
  PHONE_VERIFICATION_CLEANUP: 4,
} as const;

export type CronLockKey = (typeof CRON_LOCK)[keyof typeof CRON_LOCK];

/** What one call did: ran the job (and its result), or skipped it because another instance holds the lock. */
export type CronRun<T> = { status: 'ran'; result: T } | { status: 'skipped' };

/** Long enough for any daily job of the API; a job that may run longer passes its own. */
const DEFAULT_TIMEOUT_MS = 10 * 60_000;

const logger = new Logger('CronLock');

/**
 * Runs `job` once across every API instance (story 14-04): a transaction takes
 * `pg_try_advisory_xact_lock(CRON_LOCK_CLASS, key)`; if another instance holds it, the call is
 * skipped (the other run already does the work) and logged at debug level.
 *
 * The lock is the transaction's (`_xact_`): Postgres frees it at commit, at rollback and when the
 * connection dies with its process; a session lock freed by an `unlock` on another pooled
 * connection would stay held. The job runs beside the transaction, on its own queries and
 * transactions (binah's jobs open their own; nesting them in the lock's would change their
 * isolation), so the lock is held for the whole run, on one pooled connection.
 *
 * A stuck job frees the lock after `timeoutMs`: Prisma rolls the transaction back, and Postgres
 * itself ends the connection when it sits idle in the transaction a little longer
 * (`idle_in_transaction_session_timeout`, local to it), should the process hang. The job's promise
 * is not cancelled: past the timeout, a slow run may overlap the next one, so the timeout is set
 * above the job's longest run.
 *
 * Each run gets its own correlation id, so the lines of two runs of one job never mix in the logs.
 */
export async function withCronLock<T>(
  prisma: PrismaService,
  key: CronLockKey,
  job: () => Promise<T>,
  { timeoutMs = DEFAULT_TIMEOUT_MS }: { timeoutMs?: number } = {},
): Promise<CronRun<T>> {
  return runWithRequestContext({ requestId: `cron-${randomUUID()}` }, () =>
    prisma.$transaction(
      async (tx) => {
        const [row] = await tx.$queryRaw<{ locked: boolean }[]>`
          SELECT pg_try_advisory_xact_lock(${CRON_LOCK_CLASS}::int, ${key}::int) AS locked`;
        if (!row?.locked) {
          logger.debug(`Cron ${key} skipped: another instance runs it`);
          return { status: 'skipped' } as const;
        }
        await tx.$queryRaw`SELECT set_config('idle_in_transaction_session_timeout', ${`${timeoutMs + 5_000}ms`}, true)`;
        return { status: 'ran', result: await job() } as const;
      },
      { timeout: timeoutMs },
    ),
  );
}
