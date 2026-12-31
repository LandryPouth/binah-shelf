import { HttpException, Injectable } from '@nestjs/common';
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
  /** Our API error code (`INTERNAL`, `SERVICE_UNAVAILABLE`…), a constant. */
  errorCode?: string;
  status?: number;
  /** `payment`: our operation's id, to find the row the report is about. */
  operationId?: string;
  /** `payment`: the money going out's row (story 08-14): a uuid of ours, never its number. */
  disbursementId?: string;
  /**
   * `payment`: the provider's operation id when our database could not keep it (story 08-01): the
   * only trace left of it. As `IDOPER-…`: bare digits would be scrubbed as a phone number.
   */
  providerRef?: string;
  /** A scheduled job's lock key (`CRON_LOCK`), for `source: 'cron'`. */
  job?: number;
};

/**
 * The only door to the error service: business code never calls the SDK. Without
 * Sentry started (no `SENTRY_DSN`, or a local run) the no-op one is used, so the code lands before the Sentry account exists.
 */
export abstract class ErrorReporter {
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
 * An error as it may leave: an `HttpException` keeps its message (ours, scrubbed); anything
 * else keeps only its type, its library code and its stack frames, like the logs
 * (`describeError`): a Prisma or driver message prints the query's values, names included,
 * which no pattern can catch.
 */
export function reportableError(error: unknown): Error {
  if (error instanceof HttpException) {
    const safe = new Error(scrubReportText(error.message));
    safe.name = error.name;
    const { stack } = describeError(error);
    safe.stack = typeof stack === 'string' ? stack : '';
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
  safe.stack = typeof reduced.stack === 'string' ? reduced.stack : '';
  return safe;
}

/**
 * A failure to send is swallowed, never logged at `error` level (that would loop) and never
 * retried: the error service being down must not become an outage of the API.
 */
@Injectable()
export class SentryErrorReporter extends ErrorReporter {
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
      const subject = context.disbursementId ?? context.operationId ?? '';
      Sentry.captureException(safe, {
        ...(context.source === 'payment' ? { fingerprint: [safe.name, context.errorCode ?? '', subject] } : {}),
        tags: {
          source: context.source,
          ...(context.requestId ? { requestId: context.requestId } : {}),
          ...(context.errorCode ? { errorCode: context.errorCode } : {}),
          ...(context.status ? { status: String(context.status) } : {}),
          ...(context.operationId ? { operationId: context.operationId } : {}),
          ...(context.disbursementId ? { disbursementId: context.disbursementId } : {}),
          ...(context.providerRef ? { providerRef: context.providerRef } : {}),
          ...(context.job !== undefined ? { job: String(context.job) } : {}),
        },
      });
    } catch {
      // Deliberately silent, see above.
    }
  }
}

/** The Sentry reporter exactly when `instrument.ts` started Sentry (same rule, same options). */
export function createErrorReporter(): ErrorReporter {
  return sentryNodeOptions(process.env)
    ? new SentryErrorReporter()
    : new NoopErrorReporter();
}
