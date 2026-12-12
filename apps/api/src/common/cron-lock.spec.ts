import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PrismaService } from '../prisma/prisma.service.js';
import { CRON_LOCK, CRON_LOCK_CLASS, DEFAULT_MIN_HOLD_MS, withCronLock } from './cron-lock.js';
import { currentRequestId } from './logging/request-context.js';

/** A client whose transaction runs its callback on `tx`, whose first query answers `locked`. */
function fakePrisma(locked: boolean) {
  const queryRaw = vi.fn().mockResolvedValueOnce([{ locked }]).mockResolvedValue([]);
  const tx = { $queryRaw: queryRaw };
  const $transaction = vi.fn(async (fn: (t: typeof tx) => Promise<unknown>, _options?: unknown) => fn(tx));
  return { prisma: { $transaction } as unknown as PrismaService, $transaction, queryRaw };
}

/** These cases are about the lock itself, not the minimum hold, which has its own cases below. */
const NO_HOLD = { minHoldMs: 0 };

describe('withCronLock (story 14-04)', () => {
  it('runs the job and returns its result when it takes the lock', async () => {
    const { prisma } = fakePrisma(true);
    const job = vi.fn().mockResolvedValue(7);
    await expect(withCronLock(prisma, CRON_LOCK.STOCK_HOLD_SWEEP, job, NO_HOLD)).resolves.toEqual({ status: 'ran', result: 7 });
    expect(job).toHaveBeenCalledTimes(1);
  });

  it('skips the job when another instance holds the lock', async () => {
    const { prisma } = fakePrisma(false);
    const job = vi.fn();
    await expect(withCronLock(prisma, CRON_LOCK.STOCK_HOLD_SWEEP, job, NO_HOLD)).resolves.toEqual({ status: 'skipped' });
    expect(job).not.toHaveBeenCalled();
  });

  it("takes the two-key lock of the jobs' class and this job's key", async () => {
    const { prisma, queryRaw } = fakePrisma(true);
    await withCronLock(prisma, CRON_LOCK.PHOTO_CLEANUP, async () => undefined, NO_HOLD);
    const [strings, ...values] = queryRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
    expect(strings.join('?')).toContain('pg_try_advisory_xact_lock(?::int, ?::int)');
    expect(values).toEqual([CRON_LOCK_CLASS, CRON_LOCK.PHOTO_CLEANUP]);
  });

  it('propagates an error of the job (its transaction rolls back, freeing the lock)', async () => {
    const { prisma } = fakePrisma(true);
    await expect(withCronLock(prisma, CRON_LOCK.SESSION_CLEANUP, () => Promise.reject(new Error('boom')), NO_HOLD)).rejects.toThrow('boom');
  });

  it('timeout: bounds the lock transaction, 10 minutes unless the job says otherwise', async () => {
    const first = fakePrisma(true);
    await withCronLock(first.prisma, CRON_LOCK.SESSION_CLEANUP, async () => undefined, NO_HOLD);
    expect(first.$transaction).toHaveBeenCalledWith(expect.any(Function), { timeout: 600_000 });
    const second = fakePrisma(true);
    await withCronLock(second.prisma, CRON_LOCK.STOCK_HOLD_SWEEP, async () => undefined, { timeoutMs: 50_000, minHoldMs: 0 });
    expect(second.$transaction).toHaveBeenCalledWith(expect.any(Function), { timeout: 50_000 });
    // Postgres ends the connection itself a little later, should the process hang.
    const [strings, value] = second.queryRaw.mock.calls[1] as [TemplateStringsArray, unknown];
    expect(strings.join('?')).toContain("set_config('idle_in_transaction_session_timeout', ?, true)");
    expect(value).toBe('55000ms');
  });

  it('gives each run its own correlation id, gone after the run', async () => {
    const seen: (string | undefined)[] = [];
    for (let i = 0; i < 2; i++) {
      const { prisma } = fakePrisma(true);
      await withCronLock(prisma, CRON_LOCK.STOCK_HOLD_SWEEP, async () => {
        seen.push(currentRequestId());
      }, NO_HOLD);
    }
    expect(seen[0]).toMatch(/^cron-/);
    expect(seen[1]).toMatch(/^cron-/);
    expect(seen[0]).not.toBe(seen[1]);
    expect(currentRequestId()).toBeUndefined();
  });

  it('min hold: a fast job keeps the lock until minHoldMs after its start, so a late instance of the same run skips', async () => {
    vi.useFakeTimers();
    try {
      const { prisma } = fakePrisma(true);
      let settled = false;
      const run = withCronLock(prisma, CRON_LOCK.SESSION_CLEANUP, async () => 'done', { minHoldMs: 5_000 }).then((r) => {
        settled = true;
        return r;
      });
      await vi.advanceTimersByTimeAsync(4_900);
      // The job is over, but its transaction (and so the lock) is still open.
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(200);
      await expect(run).resolves.toEqual({ status: 'ran', result: 'done' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('min hold: a daily job holds the lock 30 s by default; a job longer than that is not held further', async () => {
    expect(DEFAULT_MIN_HOLD_MS).toBe(30_000);
    vi.useFakeTimers();
    try {
      const { prisma } = fakePrisma(true);
      let settled = false;
      const run = withCronLock(prisma, CRON_LOCK.SESSION_CLEANUP, async () => undefined).then(() => (settled = true));
      await vi.advanceTimersByTimeAsync(29_000);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1_100);
      expect(settled).toBe(true);
      await run;
      // A job that already took longer than the hold returns as soon as it is done.
      const slow = fakePrisma(true);
      let slowSettled = false;
      const slowRun = withCronLock(slow.prisma, CRON_LOCK.SESSION_CLEANUP, () => new Promise<void>((r) => setTimeout(r, 40_000))).then(() => (slowSettled = true));
      await vi.advanceTimersByTimeAsync(40_000);
      expect(slowSettled).toBe(true);
      await slowRun;
    } finally {
      vi.useRealTimers();
    }
  });

  it('min hold: refused when it does not stay below the timeout', async () => {
    const { prisma, $transaction } = fakePrisma(true);
    await expect(withCronLock(prisma, CRON_LOCK.STOCK_HOLD_SWEEP, async () => 1, { timeoutMs: 1_000, minHoldMs: 1_000 })).rejects.toThrow('minHoldMs');
    expect($transaction).not.toHaveBeenCalled();
  });

  it('a skipped call returns at once: the hold is only for the run that took the lock', async () => {
    vi.useFakeTimers();
    try {
      const { prisma } = fakePrisma(false);
      let settled = false;
      const run = withCronLock(prisma, CRON_LOCK.SESSION_CLEANUP, async () => undefined).then(() => (settled = true));
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).toBe(true);
      await run;
    } finally {
      vi.useRealTimers();
    }
  });

  it('gives every job its own key', () => {
    const keys = Object.values(CRON_LOCK);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('own lock class: distinct from every other advisory-lock class in src', () => {
    const src = join(dirname(fileURLToPath(import.meta.url)), '..');
    const sources = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
        return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
      });
    const classes = sources(src).flatMap((path) => {
      const text = readFileSync(path, 'utf8');
      const named = [...text.matchAll(/\b([A-Z_]+_LOCK_CLASS)\s*=\s*(\d+)/g)].map((m) => ({
        file: relative(src, path),
        name: m[1]!,
        value: Number(m[2]),
      }));
      // A lock call with its class written inline, with no named constant, counts too.
      const inline = [...text.matchAll(/pg_(?:try_)?advisory_(?:xact_)?lock(?:_shared)?\(\s*(\d+)\s*(?:::\w+\s*)?,/g)].map((m) => ({
        file: relative(src, path),
        name: `inline ${m[1]} in ${relative(src, path)}`,
        value: Number(m[1]),
      }));
      return [...named, ...inline];
    });
    // The holds', the shelf's and the cart's classes are seen, so the scan reads what it should.
    expect(classes.map((c) => c.name)).toEqual(expect.arrayContaining(['HOLD_LOCK_CLASS', 'SHELF_LOCK_CLASS', 'CART_LOCK_CLASS', 'CRON_LOCK_CLASS']));
    const others = classes.filter((c) => c.name !== 'CRON_LOCK_CLASS');
    expect(others.filter((c) => c.value === CRON_LOCK_CLASS)).toEqual([]);
    const values = classes.map((c) => c.value);
    expect(new Set(values).size).toBe(values.length);
  });
});
