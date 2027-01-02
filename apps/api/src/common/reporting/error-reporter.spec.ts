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

describe('SentryErrorReporter: the same failure is sent once in 15 min (story 08-14, review round 4)', () => {
  const MINUTE = 60_000;
  let time = 0;
  const reporterAt = () => new SentryErrorReporter(() => time);
  beforeEach(() => {
    time = 1_000;
    captureException.mockReset();
  });
  afterEach(() => vi.restoreAllMocks());

  const sent = () => captureException.mock.calls.length;
  const failedStep = { source: 'payment', errorCode: 'DISBURSEMENT_JOB_FAILED', step: 'masking' } as const;
  /** Thrown where `frames` say, as a library's error is: one top frame for all its callers. */
  const thrown = (frames: string[], code = 'P2010') => Object.assign(new Error('refused'), { name: 'PrismaClientKnownRequestError', code, stack: ['PrismaClientKnownRequestError: refused', ...frames.map((frame) => `    at ${frame}`)].join('\n') });
  const LIBRARY = 'handle (/app/node_modules/@prisma/client/runtime/client.js:1:1)';

  it('again at once, and 1 ms short of 15 min: held back and logged; at 15 min: sent', () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const reporter = reporterAt();
    const error = thrown([LIBRARY]);
    reporter.capture(error, failedStep);
    reporter.capture(error, failedStep);
    time += 15 * MINUTE - 1;
    reporter.capture(error, failedStep);
    expect(sent()).toBe(1);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/not sent.*P2010.*DISBURSEMENT_JOB_FAILED.*masking/);
    time += 1;
    reporter.capture(error, failedStep);
    expect(sent()).toBe(2);
  });

  it('another type, library code, place, step, job, source or row is another failure', () => {
    const reporter = reporterAt();
    const here = 'save (/app/src/payments/a.ts:1:1)';
    const error = thrown([LIBRARY, here]);
    const reports: [unknown, Parameters<SentryErrorReporter['capture']>[1]][] = [
      [error, failedStep],
      [new TypeError('x'), failedStep],
      [thrown([LIBRARY, here], 'P1001'), failedStep],
      [thrown([LIBRARY, 'read (/app/src/payments/b.ts:1:1)']), failedStep],
      [error, { ...failedStep, step: 'reminders' }],
      [error, { source: 'cron', job: 18 }],
      [error, { source: 'cron', job: 15 }],
      [error, { source: 'http', errorCode: 'INTERNAL' }],
      [error, { ...failedStep, disbursementId: 'd-1' }],
      [error, { ...failedStep, disbursementId: 'd-2' }],
      [error, { ...failedStep, operationId: 'op-1' }],
    ];
    for (const [what, context] of [...reports, ...reports]) reporter.capture(what, context);
    expect(sent()).toBe(reports.length);
  });

  it('two routes that fail in the same place are two failures; one route again is the same', () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const reporter = reporterAt();
    const error = thrown([LIBRARY]);
    const failing = (route: string, requestId: string) => reporter.capture(error, { source: 'http', errorCode: 'INTERNAL', status: 500, requestId, route });
    failing('/v1/stores/:slug', 'r-1');
    failing('/v1/books/:id', 'r-2');
    failing('/v1/stores/:slug', 'r-3');
    failing('/v1/books/:id', 'r-4');
    expect(sent()).toBe(2);
  });

  it('a money alert is never held back: each with its own timer, or said once of an operation', () => {
    const reporter = reporterAt();
    const codes = [
      ...['CEILING', 'BALANCE', 'AUTH', 'IDENTIFICATION', 'UNKNOWN_ANSWER', 'DAILY_LIMIT', 'MISMATCH', 'RESTORE', 'GATE_MISSING'].map((code) => `MONEY_OUT_STOPPED_${code}`),
      ...['HELD', 'UNKNOWN', 'LATE', 'MISMATCH', 'MORE_WAITING'].map((code) => `DISBURSEMENT_${code}`),
      ...['ANSWER_LOST', 'IDOPER_TAKEN', 'SENDING_STALE', 'REQUIRES_REVIEW'].map((code) => `PAYMENT_${code}`),
    ];
    const error = thrown([LIBRARY]);
    for (const errorCode of [...codes, ...codes]) reporter.capture(error, { source: 'payment', errorCode, disbursementId: 'd-1' });
    expect(sent()).toBe(codes.length * 2);
  });

  it('the release’s alerts all leave, at every run of its 10 min job (story 08-13)', () => {
    const reporter = reporterAt();
    const error = thrown([LIBRARY]);
    for (let run = 0; run < 6; run++, time += 10 * MINUTE) {
      for (const errorCode of ['ESCROW_MISMATCH', 'ESCROW_RELEASE_FAILED']) reporter.capture(error, { source: 'payment', errorCode, operationId: 'op-1' });
    }
    expect(sent()).toBe(12);
  });

  it('a failure that repeats is held back, the failed polls of one payment included', () => {
    const reporter = reporterAt();
    const codes = ['DISBURSEMENT_JOB_FAILED', 'DISBURSEMENT_HOOK_FAILED', 'DISBURSEMENT_SEND_FAILED', 'DISBURSEMENT_END_FAILED', 'PAYMENT_POLL_FAILED', 'PROVIDER_ERROR', 'PROVIDER_UNKNOWN'];
    const error = thrown([LIBRARY]);
    for (let run = 0; run < 40; run++) for (const errorCode of codes) reporter.capture(error, { source: 'payment', errorCode, operationId: 'op-1' });
    expect(sent()).toBe(codes.length);
  });

  it('1 000 failures remembered at most: past it, the oldest may be sent once more', () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const reporter = reporterAt();
    const report = (row: number) => reporter.capture(new Error('x'), { source: 'payment', errorCode: 'DISBURSEMENT_END_FAILED', disbursementId: `d-${row}` });
    for (let row = 0; row <= 1_000; row++) report(row);
    report(1);
    expect(sent()).toBe(1_001);
    report(0);
    expect(sent()).toBe(1_002);
  });

  it('a job’s step is in the fingerprint and a tag', () => {
    reporterAt().capture(new TypeError('x'), failedStep);
    expect(captureException.mock.calls[0]?.[1]).toMatchObject({ fingerprint: ['TypeError', 'DISBURSEMENT_JOB_FAILED', '', 'masking'], tags: { step: 'masking' } });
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

/** The frames the repository's @sentry/node sends for an error, innermost last. */
async function sentFrames(error: Error): Promise<(string | undefined)[]> {
  let frames: (string | undefined)[] = [];
  const client = new Sentry.NodeClient({
    dsn: 'https://public@o0.ingest.example.com/1',
    integrations: [],
    stackParser: Sentry.defaultStackParser,
    transport: () => ({ send: async () => ({}), flush: async () => true }),
    beforeSend: (event) => {
      frames = event.exception?.values?.[0]?.stacktrace?.frames?.map((frame) => frame.function) ?? [];
      return null;
    },
  });
  client.init();
  client.captureException(error);
  await client.flush(1_000);
  return frames;
}

describe('the frames Sentry reads from a reportable error', () => {
  it.each<[string, new (message: string) => Error]>([
    ['a library error', TypeError],
    ['an HttpException', InternalServerErrorException],
  ])('%s keeps its innermost frame, and no line of its message', async (_name, Thrown) => {
    function innermost(): never {
      throw new Thrown('refused for Aïcha Mballa\n    at leakedFromTheMessage (aicha@example.cm:1:1)');
    }
    function caller(): void {
      innermost();
    }
    let thrown: unknown;
    try {
      caller();
    } catch (error) {
      thrown = error;
    }
    const safe = reportableError(thrown);
    expect((await sentFrames(safe)).slice(-2)).toEqual(['caller', 'innermost']);
    expect(safe.stack).not.toMatch(/aicha|Mballa|leakedFromTheMessage/i);
    expect(safe.stack?.split('\n')[0]).toBe(Thrown.name);
  });
});
