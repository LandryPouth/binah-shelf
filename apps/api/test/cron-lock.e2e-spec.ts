import type { INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { CRON_LOCK, withCronLock, type CronLockKey } from '../src/common/cron-lock.js';
import { STOCK_HOLD_SWEEP_JOB, STOCK_HOLD_SWEEP_MIN_HOLD_MS, StockHolds, StockHoldSweep } from '../src/inventory/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

/** A key no real job uses, so the scheduler of this app never competes for it. */
const TEST_KEY = 99 as CronLockKey;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** The cases about the lock itself, not about its minimum hold. */
const NO_HOLD = { minHoldMs: 0 };

describe('scheduled jobs run once across instances (story 14-04)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  /** A second client: a second API instance has its own pool of connections. */
  let other: PrismaService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    // The real every-minute sweep must not take the lock while the test does.
    await app.get(SchedulerRegistry).getCronJob(STOCK_HOLD_SWEEP_JOB).stop();
    prisma = app.get(PrismaService);
    other = new PrismaService();
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await other?.$disconnect();
    await app?.close();
  });

  it('two sweeps, one run: started together, the body runs once and the other call is skipped', async () => {
    const holds = app.get(StockHolds);
    let bodies = 0;
    vi.spyOn(holds, 'expireOverdue').mockImplementation(async () => {
      bodies += 1;
      await sleep(500);
      return 0;
    });
    const sweep = app.get(StockHoldSweep);
    // The second instance: the same job on the other pool.
    const second = new StockHoldSweep(holds, other);
    const runs = await Promise.all([sweep.run(), second.run()]);
    expect(bodies).toBe(1);
    expect(runs.map((r) => r.status).sort((a, b) => a.localeCompare(b))).toEqual(['ran', 'skipped']);
    // Once the first run is over (its minimum hold included), the next one takes the lock again.
    await expect(sweep.run()).resolves.toEqual({ status: 'ran', result: undefined });
    expect(bodies).toBe(2);
  }, 30_000);

  it('one scheduled run, two instances a moment apart: a fast sweep still runs once (review round 1)', async () => {
    const holds = app.get(StockHolds);
    let bodies = 0;
    // A fast body: done long before the late instance tries.
    vi.spyOn(holds, 'expireOverdue').mockImplementation(async () => {
      bodies += 1;
      return 0;
    });
    const sweep = app.get(StockHoldSweep);
    const second = new StockHoldSweep(holds, other);
    const startedAt = Date.now();
    const early = sweep.run();
    await sleep(100);
    const late = await second.run();
    expect(late).toEqual({ status: 'skipped' });
    await expect(early).resolves.toEqual({ status: 'ran', result: undefined });
    expect(bodies).toBe(1);
    // The early run kept the lock for its minimum hold, well below the minute between sweeps.
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(STOCK_HOLD_SWEEP_MIN_HOLD_MS - 50);
    expect(STOCK_HOLD_SWEEP_MIN_HOLD_MS).toBeLessThan(60_000);
  }, 30_000);

  it('a late instance still skips a few seconds later while the hold lasts, then the next run takes the lock', async () => {
    let bodies = 0;
    const fast = async () => {
      bodies += 1;
    };
    const early = withCronLock(prisma, TEST_KEY, fast, { minHoldMs: 1_500 });
    await sleep(1_000);
    await expect(withCronLock(other, TEST_KEY, fast, NO_HOLD)).resolves.toEqual({ status: 'skipped' });
    await expect(early).resolves.toEqual({ status: 'ran', result: undefined });
    await expect(withCronLock(other, TEST_KEY, fast, NO_HOLD)).resolves.toEqual({ status: 'ran', result: undefined });
    expect(bodies).toBe(2);
  });

  it('two different jobs do not block each other', async () => {
    let released!: () => void;
    const held = withCronLock(prisma, TEST_KEY, () => new Promise<void>((resolve) => (released = resolve)), NO_HOLD);
    await sleep(200);
    await expect(withCronLock(other, CRON_LOCK.SESSION_CLEANUP, async () => 'other job', NO_HOLD)).resolves.toEqual({ status: 'ran', result: 'other job' });
    await expect(withCronLock(other, TEST_KEY, async () => 'same job', NO_HOLD)).resolves.toEqual({ status: 'skipped' });
    released();
    await expect(held).resolves.toEqual({ status: 'ran', result: undefined });
  });

  it('timeout: a stuck run frees the lock when its transaction times out, and the next run takes it', async () => {
    const stuck = withCronLock(prisma, TEST_KEY, () => sleep(3_000), { timeoutMs: 400, minHoldMs: 0 });
    await sleep(100);
    // While it holds the lock, another instance skips.
    await expect(withCronLock(other, TEST_KEY, async () => 'too early', NO_HOLD)).resolves.toEqual({ status: 'skipped' });
    await expect(stuck).rejects.toThrow();
    await expect(withCronLock(other, TEST_KEY, async () => 'next run', NO_HOLD)).resolves.toEqual({ status: 'ran', result: 'next run' });
  });

  it('every scheduled job at once on one instance: each takes its lock and queries, none waits for a connection', async () => {
    // At :00 and :30 most jobs start together (story 13-07, P2028 on the preview). Keys no real job uses.
    const runs = Object.keys(CRON_LOCK).map((_, i) =>
      withCronLock(other, (100 + i) as CronLockKey, () => other.$queryRaw`SELECT 1 AS ok`, { timeoutMs: 5_000, minHoldMs: 0 }),
    );
    const outcomes = await Promise.allSettled(runs);
    expect(outcomes.filter((run) => run.status === 'fulfilled' && run.value.status === 'ran')).toHaveLength(runs.length);
  });
});
