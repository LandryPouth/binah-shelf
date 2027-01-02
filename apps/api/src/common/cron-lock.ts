import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { PrismaClient } from '../generated/prisma/client.js';
import { currentRequestId, runWithRequestContext } from './logging/request-context.js';
import { type ErrorReporter, NoopErrorReporter } from './reporting/error-reporter.js';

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
  ORDER_EXPIRY_SWEEP: 5,
  NOTIFICATION_SWEEP: 6,
  TITLE_LINKS: 7,
  REQUEST_EXPIRY_SWEEP: 8,
  REQUEST_FOUND_SWEEP: 9,
  META_WEBHOOK_CLEANUP: 10,
  SHELF_ALERTS_SWEEP: 11,
  PRODUCT_VIEW_PURGE: 12,
  // Story 15-08's covers.
  COVER_FETCH: 13,
  // Story 09-04's escalation of disputes left unanswered or unsettled.
  DISPUTE_ESCALATION_SWEEP: 14,
  // Story 08-01's reading of the provider's operations (no webhook, gap G1).
  PAYMENT_POLL: 15,
  // Story 08-05's holder's name asked again (19 to 22 are reserved for the stories beside it).
  PAYOUT_HOLDER_CHECK: 16,
  // Story 08-13's release of the money held, 24 h after the handover.
  ESCROW_RELEASE: 17,
  // Story 08-14's money going out: one call to `disburse` at a time.
  DISBURSEMENTS: 18,
  // Story 08-06's 10:00 payouts to the shops.
  PAYOUT_BATCH: 19,
  // Story 08-07's refunds that start by themselves.
  REFUNDS: 20,
  // Story 08-09's comparison with MMGate's balance at night.
  RECONCILIATION: 21,
  // Story 18-01's reliability facts (22 is left to story 08-15).
  RELIABILITY_FACTS: 23,
} as const;

export type CronLockKey = (typeof CRON_LOCK)[keyof typeof CRON_LOCK];

/** What one call did: ran the job (and its result), or skipped it because another instance holds the lock. */
export type CronRun<T> = { status: 'ran'; result: T } | { status: 'skipped' };

/** Long enough for any daily job of the API; a job that may run longer passes its own. */
export const DEFAULT_TIMEOUT_MS = 10 * 60_000;

/**
 * How long a run keeps the lock at least, counted from its start, for a daily job: two instances
 * fire the same scheduled run a few milliseconds to a few seconds apart (clocks, start-up, load),
 * and a fast job would commit and free the lock before the late instance tries; held this long,
 * the late one finds it taken and skips. Far below a day; a job on a shorter period passes its own,
 * always well below its period.
 */
export const DEFAULT_MIN_HOLD_MS = 30_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const logger = new Logger('CronLock');

/**
 * Where a failed scheduled run is reported (story 14-01): the app's `ErrorReporter`, set by
 * `ReportingModule` at start-up; the no-op one until then (and in a test without the module).
 */
let cronReporter: ErrorReporter = new NoopErrorReporter();
/** Errors already reported, so a job that catches its own failure never reports it twice. */
const reported = new WeakSet<object>();

export function reportCronErrorsTo(reporter: ErrorReporter): void {
  cronReporter = reporter;
}

/**
 * Reports a failed scheduled run once, with its run's correlation id: `withCronLock` calls it for
 * any failure (the job's or the lock's), and a job that swallows its errors calls it in its catch
 * (the hold sweep) for what failed outside the lock.
 */
export function reportCronError(error: unknown, key: CronLockKey): void {
  if (typeof error === 'object' && error !== null) {
    if (reported.has(error)) return;
    reported.add(error);
  }
  const requestId = currentRequestId();
  cronReporter.capture(error, { source: 'cron', job: key, ...(requestId ? { requestId } : {}) });
}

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
 * The lock is kept at least `minHoldMs` from the run's start, even when the job is done sooner:
 * freed at once, a fast job would let the same scheduled run of a late instance take it again a
 * moment later and do the work twice. So « once » holds for one scheduled run across instances, not
 * only for two runs at the same instant. `minHoldMs` stays below `timeoutMs` and below the period.
 *
 * Each run gets its own correlation id, so the lines of two runs of one job never mix in the logs.
 */
export async function withCronLock<T>(
  // Not `PrismaService`: it reads `CRON_LOCK` to size its pool, and the two files would import each other.
  prisma: Pick<PrismaClient, '$transaction'>,
  key: CronLockKey,
  job: () => Promise<T>,
  { timeoutMs = DEFAULT_TIMEOUT_MS, minHoldMs = DEFAULT_MIN_HOLD_MS }: { timeoutMs?: number; minHoldMs?: number } = {},
): Promise<CronRun<T>> {
  if (minHoldMs >= timeoutMs) throw new Error(`Cron ${key}: minHoldMs (${minHoldMs}) must stay below timeoutMs (${timeoutMs})`);
  const startedAt = Date.now();
  return runWithRequestContext({ requestId: `cron-${randomUUID()}` }, async () => {
    try {
      return await runLocked();
    } catch (error) {
      reportCronError(error, key);
      throw error;
    }
  });

  function runLocked(): Promise<CronRun<T>> {
    return prisma.$transaction(
      async (tx) => {
        const [row] = await tx.$queryRaw<{ locked: boolean }[]>`
          SELECT pg_try_advisory_xact_lock(${CRON_LOCK_CLASS}::int, ${key}::int) AS locked`;
        if (!row?.locked) {
          logger.debug(`Cron ${key} skipped: another instance runs it`);
          return { status: 'skipped' } as const;
        }
        await tx.$queryRaw`SELECT set_config('idle_in_transaction_session_timeout', ${`${timeoutMs + 5_000}ms`}, true)`;
        const result = await job();
        const rest = minHoldMs - (Date.now() - startedAt);
        if (rest > 0) await sleep(rest);
        return { status: 'ran', result } as const;
      },
      { timeout: timeoutMs },
    );
  }
}
