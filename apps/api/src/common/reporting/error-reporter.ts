import { HttpException, Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/node';
import { describeError } from '../logging/redact.js';
import { sentryNodeOptions } from './sentry-options.js';
import { scrubReportText } from './scrub.js';

/** Where an unexpected error happened, joined to the logs by the request id. */
export type ErrorContext = {
  /**
   * `notification`: a WhatsApp message the provider refused (story 11-01), never its number or parameters.
   * `payment`: a payment provider's answer we cannot read or that is ours to fix (story 08-01): its
   * normalised kind and code only, never the number, the URL or the token.
   */
  source: 'http' | 'cron' | 'notification' | 'payment';
  requestId?: string;
  /** `http`: the matched route's pattern as registered (`/v1/books/:id`), never the path asked. */
  route?: string;
  /** Our API error code (`INTERNAL`, `SERVICE_UNAVAILABLE`…), a constant. */
  errorCode?: string;
  status?: number;
  /** `payment`: our operation's id, to find the row the report is about. */
  operationId?: string;
  /** `payment`: the money going out's row (story 08-14): a uuid of ours, never its number. */
  disbursementId?: string;
  /** `payment`: the shop whose payout failed (story 08-06): a uuid of ours. */
  storeId?: string;
  /** `payment`: a refund, or the order one is owed on (story 08-07): uuids of ours. */
  refundId?: string;
  orderId?: string;
  /**
   * `payment`: the provider's operation id when our database could not keep it (story 08-01): the
   * only trace left of it. As `IDOPER-…`: bare digits would be scrubbed as a phone number.
   */
  providerRef?: string;
  /** A scheduled job's lock key (`CRON_LOCK`), for `source: 'cron'`. */
  job?: number;
  /** `payment`: which step of a job failed, a constant of ours (story 08-14). */
  step?: string;
};

/**
 * The same failure leaves once in this long (story 08-14, review round 4): repeating, it would use up
 * the error service's quota, which the money alerts need.
 */
const SAME_AGAIN_AFTER_MS = 15 * 60_000;
/** Failures remembered as sent; past it the oldest is forgotten, and may leave once more. */
const SENT_REMEMBERED_MAX = 1_000;
/**
 * Never held back, beside every `MONEY_OUT_STOPPED_…`: each of these has its own timer (the money
 * going out's reminders, the release's 10 min job, story 08-13) or is said once of an operation. A
 * money alert is never swallowed.
 * `PAYMENT_POLL_FAILED` is not one of them: it comes back at every read that fails.
 */
const NEVER_HELD_BACK: ReadonlySet<string> = new Set([
  'DISBURSEMENT_HELD',
  'DISBURSEMENT_UNKNOWN',
  'DISBURSEMENT_LATE',
  'DISBURSEMENT_MISMATCH',
  'DISBURSEMENT_MORE_WAITING',
  'PAYMENT_ANSWER_LOST',
  'PAYMENT_IDOPER_TAKEN',
  'PAYMENT_SENDING_STALE',
  'PAYMENT_REQUIRES_REVIEW',
  // Story 08-07: one a day a refund, its own timer.
  'REFUND_WAITING',
  'ESCROW_MISMATCH',
  'ESCROW_RELEASE_FAILED',
]);

const neverHeldBack = ({ source, errorCode = '' }: ErrorContext) =>
  source === 'payment' && (errorCode.startsWith('MONEY_OUT_STOPPED_') || NEVER_HELD_BACK.has(errorCode));

/**
 * What makes two reports the same failure: its type and library code, who says it, the row or the
 * route it is about, and where it was thrown. Both the top frame and the first of our own: a library's errors
 * share their top frame, whoever called it.
 */
function failureKey(error: unknown, safe: Error, context: ErrorContext): string {
  const frames = (safe.stack ?? '').split('\n').filter((line) => /^\s+at /.test(line));
  const ours = frames.find((line) => !line.includes('node_modules') && !line.includes('node:'));
  const { source, errorCode, job, step, disbursementId, operationId, refundId, orderId, storeId, route } = context;
  // An `HttpException`'s message may hold what changes at each request: not part of the key.
  return JSON.stringify([safe.name, error instanceof HttpException ? '' : safe.message, source, errorCode, job, step, disbursementId, operationId, refundId, orderId, storeId, route, frames[0], ours]);
}

/**
 * The only door to the error service: business code never calls the SDK. Without
 * Sentry started (no `SENTRY_DSN`, or a local run) the no-op one is used, so the code lands before the Sentry account exists.
 */
export abstract class ErrorReporter {
  /** A reporter may hold back a failure it has just sent; a money alert, never (`SentryErrorReporter`). */
  abstract capture(error: unknown, context: ErrorContext): void;

  /**
   * Waits until nothing captured is still on its way, `timeoutMs` at most; false when something
   * still is. It does not say the service received it: a send it refused or dropped counts as done.
   * It never throws. A reporter that buffers nothing has none.
   */
  flush?(timeoutMs: number): Promise<boolean>;
}

/** Local development, tests, and any environment without a DSN: nothing leaves. */
@Injectable()
export class NoopErrorReporter extends ErrorReporter {
  capture(): void {
    // Deliberately empty.
  }
}

/**
 * The frames, under a line naming the type alone (never the message): Sentry's parser skips a
 * stack's first line as the message's, so a stack of frames only loses its innermost one.
 */
function headedStack(type: string, stack: unknown): string {
  const frames = typeof stack === 'string' ? stack.split('\n').filter((line) => /^\s+at /.test(line)) : [];
  return [type, ...frames].join('\n');
}

/**
 * An error as it may leave: an `HttpException` keeps its message (ours, scrubbed); anything
 * else keeps only its type, its library code and its stack frames, like the logs
 * (`describeError`): a Prisma or driver message prints the query's values, names included,
 * which no pattern can catch.
 */
export function reportableError(error: unknown): Error {
  if (error instanceof HttpException) {
    const safe = new Error(scrubReportText(error.message));
    safe.name = error.name;
    const { errorType, stack } = describeError(error);
    safe.stack = headedStack(String(errorType), stack);
    return safe;
  }
  if (!(error instanceof Error)) {
    const safe = new Error(`Non-error thrown (${typeof error})`);
    safe.name = 'NonError';
    return safe;
  }
  const reduced = describeError(error);
  const type = String(reduced.errorType);
  const safe = new Error(
    typeof reduced.errorCode === 'string' ? `${type} ${reduced.errorCode}` : type,
  );
  safe.name = type;
  safe.stack = headedStack(type, reduced.stack);
  return safe;
}

/**
 * A failure to send is swallowed, never logged at `error` level (that would loop) and never
 * retried: the error service being down must not become an outage of the API. The same failure is
 * sent once in 15 min (`failureKey`), and logged when held back; the reports of `neverHeldBack` all
 * leave, so `flush` never answers for one that was kept.
 */
@Injectable()
export class SentryErrorReporter extends ErrorReporter {
  private readonly logger = new Logger(SentryErrorReporter.name);
  /** When each failure was last sent, oldest first. */
  private readonly sentAt = new Map<string, number>();

  /** `now`: a monotonic time in ms; a test gives its own. */
  constructor(private readonly now: () => number = () => performance.now()) {
    super();
  }

  async flush(timeoutMs: number): Promise<boolean> {
    try {
      return await Sentry.flush(timeoutMs);
    } catch {
      return false;
    }
  }

  capture(error: unknown, context: ErrorContext): void {
    try {
      const safe = reportableError(error);
      // A money alert's message is its code alone: without this, every payout's is one issue.
      const subject = context.disbursementId ?? context.refundId ?? context.operationId ?? context.storeId ?? context.orderId ?? '';
      if (!neverHeldBack(context) && this.sentLately(failureKey(error, safe, context))) {
        this.logger.warn(`Report not sent, the same one left under 15 min ago: ${[safe.message, context.source, context.errorCode, context.job, context.step, subject].filter((part) => part !== undefined && part !== '').join(', ')}`);
        return;
      }
      Sentry.captureException(safe, {
        ...(context.source === 'payment' ? { fingerprint: [safe.name, context.errorCode ?? '', subject, ...(context.step ? [context.step] : [])] } : {}),
        tags: {
          source: context.source,
          ...(context.requestId ? { requestId: context.requestId } : {}),
          ...(context.errorCode ? { errorCode: context.errorCode } : {}),
          ...(context.status ? { status: String(context.status) } : {}),
          ...(context.operationId ? { operationId: context.operationId } : {}),
          ...(context.disbursementId ? { disbursementId: context.disbursementId } : {}),
          ...(context.storeId ? { storeId: context.storeId } : {}),
          ...(context.refundId ? { refundId: context.refundId } : {}),
          ...(context.orderId ? { orderId: context.orderId } : {}),
          ...(context.providerRef ? { providerRef: context.providerRef } : {}),
          ...(context.job !== undefined ? { job: String(context.job) } : {}),
          ...(context.step ? { step: context.step } : {}),
        },
      });
    } catch {
      // Deliberately silent, see above.
    }
  }

  /** Whether this failure left under 15 min ago; when not, it is remembered as leaving now. */
  private sentLately(key: string): boolean {
    const now = this.now();
    const at = this.sentAt.get(key);
    if (at !== undefined && now - at < SAME_AGAIN_AFTER_MS) return true;
    this.sentAt.delete(key);
    this.sentAt.set(key, now);
    if (this.sentAt.size > SENT_REMEMBERED_MAX) this.sentAt.delete(this.sentAt.keys().next().value!);
    return false;
  }
}

/** The Sentry reporter exactly when `instrument.ts` started Sentry (same rule, same options). */
export function createErrorReporter(): ErrorReporter {
  return sentryNodeOptions(process.env)
    ? new SentryErrorReporter()
    : new NoopErrorReporter();
}
