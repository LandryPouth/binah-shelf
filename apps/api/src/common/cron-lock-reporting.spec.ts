import type { PrismaService } from '../prisma/prisma.service.js';
import { CRON_LOCK, reportCronErrorsTo, withCronLock } from './cron-lock.js';
import { type ErrorContext, ErrorReporter, NoopErrorReporter } from './reporting/error-reporter.js';
import { ReportingModule } from './reporting/reporting.module.js';

class SpyReporter extends ErrorReporter {
  readonly calls: Array<{ error: unknown; context: ErrorContext }> = [];
  capture(error: unknown, context: ErrorContext): void {
    this.calls.push({ error, context });
  }
}

/** A client whose transaction runs its callback on `tx`, whose first query answers `locked`. */
function fakePrisma(locked = true) {
  const tx = { $queryRaw: vi.fn().mockResolvedValueOnce([{ locked }]).mockResolvedValue([]) };
  return { $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)) } as unknown as PrismaService;
}

describe('scheduled jobs report their failures (story 14-01, on the lock of 14-04)', () => {
  let spy: SpyReporter;
  beforeEach(() => {
    spy = new SpyReporter();
    reportCronErrorsTo(spy);
  });
  afterEach(() => reportCronErrorsTo(new NoopErrorReporter()));

  it("a job's error is reported once, as a cron failure with the job's key and its run's correlation id, then rethrown", async () => {
    const boom = new Error('boom');
    await expect(
      withCronLock(fakePrisma(), CRON_LOCK.SESSION_CLEANUP, () => Promise.reject(boom), { minHoldMs: 0 }),
    ).rejects.toBe(boom);
    expect(spy.calls).toHaveLength(1);
    expect(spy.calls[0]?.error).toBe(boom);
    expect(spy.calls[0]?.context).toMatchObject({ source: 'cron', job: CRON_LOCK.SESSION_CLEANUP });
    expect(spy.calls[0]?.context.requestId).toMatch(/^cron-/);
  });

  it('a failure of the lock itself is reported too', async () => {
    const prisma = { $transaction: vi.fn().mockRejectedValue(new Error('connection lost')) } as unknown as PrismaService;
    await expect(withCronLock(prisma, CRON_LOCK.PHOTO_CLEANUP, async () => undefined, { minHoldMs: 0 })).rejects.toThrow();
    expect(spy.calls).toHaveLength(1);
    expect(spy.calls[0]?.context).toMatchObject({ source: 'cron', job: CRON_LOCK.PHOTO_CLEANUP });
  });

  it('a skipped or successful run reports nothing', async () => {
    await withCronLock(fakePrisma(false), CRON_LOCK.SESSION_CLEANUP, async () => undefined, { minHoldMs: 0 });
    await withCronLock(fakePrisma(true), CRON_LOCK.SESSION_CLEANUP, async () => undefined, { minHoldMs: 0 });
    expect(spy.calls).toHaveLength(0);
  });

  it("a closed app hands the jobs back to the no-op reporter: a later app's failures never reach this spy", async () => {
    const module = new ReportingModule(spy);
    module.onModuleInit();
    module.onModuleDestroy();
    await expect(
      withCronLock(fakePrisma(), CRON_LOCK.SESSION_CLEANUP, () => Promise.reject(new Error('later')), { minHoldMs: 0 }),
    ).rejects.toThrow('later');
    expect(spy.calls).toHaveLength(0);
  });
});
