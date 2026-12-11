import type { INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { CRON_LOCK, withCronLock, type CronLockKey } from '../src/common/cron-lock.js';
import { STOCK_HOLD_SWEEP_JOB, StockHolds, StockHoldSweep } from '../src/inventory/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

/** A key no real job uses, so the scheduler of this app never competes for it. */
const TEST_KEY = 99 as CronLockKey;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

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
    // Once the first run is over, the next one takes the lock again.
    await expect(sweep.run()).resolves.toEqual({ status: 'ran', result: undefined });
    expect(bodies).toBe(2);
  });

  it('two different jobs do not block each other', async () => {
    let released!: () => void;
    const held = withCronLock(prisma, TEST_KEY, () => new Promise<void>((resolve) => (released = resolve)));
    await sleep(200);
    await expect(withCronLock(other, CRON_LOCK.SESSION_CLEANUP, async () => 'other job')).resolves.toEqual({ status: 'ran', result: 'other job' });
    await expect(withCronLock(other, TEST_KEY, async () => 'same job')).resolves.toEqual({ status: 'skipped' });
    released();
    await expect(held).resolves.toEqual({ status: 'ran', result: undefined });
  });

  it('timeout: a stuck run frees the lock when its transaction times out, and the next run takes it', async () => {
    const stuck = withCronLock(prisma, TEST_KEY, () => sleep(3_000), { timeoutMs: 400 });
    await sleep(100);
    // While it holds the lock, another instance skips.
    await expect(withCronLock(other, TEST_KEY, async () => 'too early')).resolves.toEqual({ status: 'skipped' });
    await expect(stuck).rejects.toThrow();
    await expect(withCronLock(other, TEST_KEY, async () => 'next run')).resolves.toEqual({ status: 'ran', result: 'next run' });
  });
});
