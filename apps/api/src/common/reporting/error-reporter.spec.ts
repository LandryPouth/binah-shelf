import { InternalServerErrorException, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/node';
import { vi } from 'vitest';
import {
  createErrorReporter,
  NoopErrorReporter,
  reportableError,
  SentryErrorReporter,
} from './error-reporter.js';

vi.mock('@sentry/node', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@sentry/node')>()),
  captureException: vi.fn(() => 'event-id'),
  flush: vi.fn(async () => true),
}));

const captureException = vi.mocked(Sentry.captureException);

describe('createErrorReporter', () => {
  const original = {
    SENTRY_DSN: process.env.SENTRY_DSN,
    SENTRY_ENVIRONMENT: process.env.SENTRY_ENVIRONMENT,
  };
  afterEach(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    captureException.mockClear();
  });

  it('noop without DSN: nothing is sent', () => {
    delete process.env.SENTRY_DSN;
    const reporter = createErrorReporter();
    reporter.capture(new Error('boom'), { source: 'http', requestId: 'r-1' });
    expect(reporter).toBeInstanceOf(NoopErrorReporter);
    expect(captureException).not.toHaveBeenCalled();
  });

  it('noop with a DSN left in a local .env (no production, no named environment)', () => {
    process.env.SENTRY_DSN = 'https://key@o0.ingest.sentry.io/0';
    delete process.env.SENTRY_ENVIRONMENT;
    expect(process.env.NODE_ENV).not.toBe('production');
    expect(createErrorReporter()).toBeInstanceOf(NoopErrorReporter);
  });

  it('Sentry with a DSN and a named environment', () => {
    process.env.SENTRY_DSN = 'https://key@o0.ingest.sentry.io/0';
    process.env.SENTRY_ENVIRONMENT = 'staging';
    expect(createErrorReporter()).toBeInstanceOf(SentryErrorReporter);
  });
});

describe('SentryErrorReporter', () => {
  afterEach(() => captureException.mockReset());

  it('sends the request id, the source and our error code as tags', () => {
    new SentryErrorReporter().capture(new TypeError('x'), {
      source: 'http',
      requestId: 'req-42',
      errorCode: 'INTERNAL',
      status: 500,
    });
    expect(captureException).toHaveBeenCalledOnce();
    expect(captureException.mock.calls[0]?.[1]).toEqual({
      tags: {
        source: 'http',
        requestId: 'req-42',
        errorCode: 'INTERNAL',
        status: '500',
      },
    });
  });

  it('a money report is its own thing for Sentry: type, code and the row, else the operation; no other report is regrouped', () => {
    const reporter = new SentryErrorReporter();
    reporter.capture(new TypeError('x'), { source: 'payment', errorCode: 'DISBURSEMENT_HELD', operationId: 'op-1', disbursementId: 'd-1' });
    reporter.capture(new TypeError('x'), { source: 'payment', errorCode: 'PAYMENT_SENDING_STALE', operationId: 'op-1' });
    reporter.capture(new TypeError('x'), { source: 'payment', errorCode: 'MONEY_OUT_STOPPED_AUTH' });
    reporter.capture(new TypeError('x'), { source: 'cron', job: 18 });
    expect(captureException.mock.calls.map(([, hint]) => (hint as { fingerprint?: string[] }).fingerprint)).toEqual([
      ['TypeError', 'DISBURSEMENT_HELD', 'd-1'],
      ['TypeError', 'PAYMENT_SENDING_STALE', 'op-1'],
      ['TypeError', 'MONEY_OUT_STOPPED_AUTH', ''],
      undefined,
    ]);
    expect(captureException.mock.calls[0]?.[1]).toMatchObject({ tags: { disbursementId: 'd-1' } });
  });

  it('flush waits for Sentry no longer than asked, and answers false when it could not', async () => {
    const flush = vi.mocked(Sentry.flush);
    const reporter = new SentryErrorReporter();
    expect(await reporter.flush(2_000)).toBe(true);
    expect(flush).toHaveBeenLastCalledWith(2_000);
    flush.mockResolvedValueOnce(false);
    expect(await reporter.flush(2_000)).toBe(false);
    flush.mockRejectedValueOnce(new Error('transport down'));
    expect(await reporter.flush(2_000)).toBe(false);
  });

  it('a send failure is swallowed and never logged as an error', () => {
    captureException.mockImplementation(() => {
      throw new Error('transport down');
    });
    const errorLog = vi.spyOn(Logger.prototype, 'error');
    expect(() =>
      new SentryErrorReporter().capture(new Error('boom'), { source: 'http' }),
    ).not.toThrow();
    expect(errorLog).not.toHaveBeenCalled();
  });
});

describe('reportableError', () => {
  it('a library error keeps its type and frames, never its message (it may print user data)', () => {
    const error = Object.assign(
      new Error('Unique constraint failed on (email)=(aicha@example.cm) for Aïcha Mballa'),
      { name: 'PrismaClientKnownRequestError', code: 'P2002' },
    );
    const safe = reportableError(error);
    expect(safe.name).toBe('PrismaClientKnownRequestError');
    expect(safe.message).toBe('PrismaClientKnownRequestError P2002');
    expect(`${safe.message}\n${safe.stack}`).not.toMatch(/aicha|Mballa/i);
    expect(safe.stack).toMatch(/^\s+at /m);
  });

  it('an HttpException keeps its message, scrubbed', () => {
    const safe = reportableError(
      new InternalServerErrorException('mail to aicha@example.cm failed'),
    );
    expect(safe.message).toBe('mail to [email] failed');
  });

  it('a thrown non-error becomes a plain error without its value', () => {
    expect(reportableError('secret token abc').message).toBe(
      'Non-error thrown (string)',
    );
  });
});
