import { CRON_LOCK, reportCronErrorsTo } from '../common/cron-lock.js';
import { type ErrorContext, ErrorReporter, NoopErrorReporter } from '../common/reporting/error-reporter.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { StockHoldSweep } from './stock-hold-sweep.service.js';
import type { StockHolds } from './stock-holds.service.js';

class SpyReporter extends ErrorReporter {
  readonly calls: Array<{ error: unknown; context: ErrorContext }> = [];
  capture(error: unknown, context: ErrorContext): void {
    this.calls.push({ error, context });
  }
}

/** A client whose transaction runs its callback on `tx`, whose first query takes the lock. */
function fakePrisma() {
  const tx = { $queryRaw: vi.fn().mockResolvedValueOnce([{ locked: true }]).mockResolvedValue([]) };
  return { $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)) } as unknown as PrismaService;
}

describe('the hold sweep reports its failures (story 14-01)', () => {
  let spy: SpyReporter;
  beforeEach(() => {
    spy = new SpyReporter();
    reportCronErrorsTo(spy);
  });
  afterEach(() => reportCronErrorsTo(new NoopErrorReporter()));

  it('the hold sweep, which swallows its errors, still reports a failed sweep, exactly once', async () => {
    const holds = { expireOverdue: vi.fn().mockRejectedValue(new Error('db down')) } as unknown as StockHolds;
    const sweep = new StockHoldSweep(holds, fakePrisma());
    // The sweep's own minimum hold is 5 s; a failure ends the run before it.
    await expect(sweep.run()).resolves.toEqual({ status: 'failed' });
    expect(spy.calls).toHaveLength(1);
    expect(spy.calls[0]?.context).toMatchObject({ source: 'cron', job: CRON_LOCK.STOCK_HOLD_SWEEP });
  });

  it('the hold sweep reports a failure outside the lock as well', async () => {
    const prisma = { $transaction: vi.fn().mockRejectedValue(new Error('pool exhausted')) } as unknown as PrismaService;
    const sweep = new StockHoldSweep({ expireOverdue: vi.fn() } as unknown as StockHolds, prisma);
    await expect(sweep.run()).resolves.toEqual({ status: 'failed' });
    expect(spy.calls).toHaveLength(1);
  });
});
