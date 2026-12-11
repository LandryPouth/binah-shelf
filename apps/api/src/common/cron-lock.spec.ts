import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PrismaService } from '../prisma/prisma.service.js';
import { CRON_LOCK, CRON_LOCK_CLASS, withCronLock } from './cron-lock.js';
import { currentRequestId } from './logging/request-context.js';

/** A client whose transaction runs its callback on `tx`, whose first query answers `locked`. */
function fakePrisma(locked: boolean) {
  const queryRaw = vi.fn().mockResolvedValueOnce([{ locked }]).mockResolvedValue([]);
  const tx = { $queryRaw: queryRaw };
  const $transaction = vi.fn(async (fn: (t: typeof tx) => Promise<unknown>, _options?: unknown) => fn(tx));
  return { prisma: { $transaction } as unknown as PrismaService, $transaction, queryRaw };
}

describe('withCronLock (story 14-04)', () => {
  it('runs the job and returns its result when it takes the lock', async () => {
    const { prisma } = fakePrisma(true);
    const job = vi.fn().mockResolvedValue(7);
    await expect(withCronLock(prisma, CRON_LOCK.STOCK_HOLD_SWEEP, job)).resolves.toEqual({ status: 'ran', result: 7 });
    expect(job).toHaveBeenCalledTimes(1);
  });

  it('skips the job when another instance holds the lock', async () => {
    const { prisma } = fakePrisma(false);
    const job = vi.fn();
    await expect(withCronLock(prisma, CRON_LOCK.STOCK_HOLD_SWEEP, job)).resolves.toEqual({ status: 'skipped' });
    expect(job).not.toHaveBeenCalled();
  });

  it("takes the two-key lock of the jobs' class and this job's key", async () => {
    const { prisma, queryRaw } = fakePrisma(true);
    await withCronLock(prisma, CRON_LOCK.PHOTO_CLEANUP, async () => undefined);
    const [strings, ...values] = queryRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
    expect(strings.join('?')).toContain('pg_try_advisory_xact_lock(?::int, ?::int)');
    expect(values).toEqual([CRON_LOCK_CLASS, CRON_LOCK.PHOTO_CLEANUP]);
  });

  it('propagates an error of the job (its transaction rolls back, freeing the lock)', async () => {
    const { prisma } = fakePrisma(true);
    await expect(withCronLock(prisma, CRON_LOCK.SESSION_CLEANUP, () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
  });

  it('timeout: bounds the lock transaction, 10 minutes unless the job says otherwise', async () => {
    const first = fakePrisma(true);
    await withCronLock(first.prisma, CRON_LOCK.SESSION_CLEANUP, async () => undefined);
    expect(first.$transaction).toHaveBeenCalledWith(expect.any(Function), { timeout: 600_000 });
    const second = fakePrisma(true);
    await withCronLock(second.prisma, CRON_LOCK.STOCK_HOLD_SWEEP, async () => undefined, { timeoutMs: 50_000 });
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
      });
    }
    expect(seen[0]).toMatch(/^cron-/);
    expect(seen[1]).toMatch(/^cron-/);
    expect(seen[0]).not.toBe(seen[1]);
    expect(currentRequestId()).toBeUndefined();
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
    const classes = sources(src).flatMap((path) =>
      [...readFileSync(path, 'utf8').matchAll(/\b([A-Z_]+_LOCK_CLASS)\s*=\s*(\d+)/g)].map((m) => ({
        file: relative(src, path),
        name: m[1]!,
        value: Number(m[2]),
      })),
    );
    // The holds', the shelf's and the cart's classes are seen, so the scan reads what it should.
    expect(classes.map((c) => c.name)).toEqual(expect.arrayContaining(['HOLD_LOCK_CLASS', 'SHELF_LOCK_CLASS', 'CART_LOCK_CLASS', 'CRON_LOCK_CLASS']));
    const others = classes.filter((c) => c.name !== 'CRON_LOCK_CLASS');
    expect(others.filter((c) => c.value === CRON_LOCK_CLASS)).toEqual([]);
    const values = classes.map((c) => c.value);
    expect(new Set(values).size).toBe(values.length);
  });
});
