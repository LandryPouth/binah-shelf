# Plan — Story 14-04

## Implementation Context

Bethl sources: `apps/api/src/common/cron-lock.ts`, `apps/api/src/common/cron-lock.spec.ts`.

Binah targets: `apps/api/src/common/cron-lock.ts` + spec, the four cron services named in spec.md and any `@Cron` added by epic 07, `apps/api/src/common/cron-lock-coverage.spec.ts`.

Execution mode: `STANDARD`. Scout pre-step: no.

Port: Prisma 7 client import (`generated/client` path in binah), ESM `.js` imports, binah's request-context for log correlation if present in `common/logging`.

## Decisions

- **Two-key advisory lock in its own class**, like `cart-lock.ts` and the shelf: no collision with any other lock.
- **Skip, not wait**: the other instance's run already does the work.
- **Class 801, keys 1–4** (`CRON_LOCK_CLASS`, `CRON_LOCK` in `common/cron-lock.ts`): the other two-key classes are 502 (holds), 606 (shelf), 701 (cart); the one-key `hashtext(…)` locks live in Postgres' one-key space, which never overlaps the two-key one. The spec reads every `*_LOCK_CLASS = N` of `src/` and fails on a duplicate.
- **The job runs beside the lock's transaction, not inside it** (differs from bethl, whose jobs take `tx`): binah's jobs open their own transactions (`expireOverdue`, the photo cleanup's per-row writes), and nesting them would change their isolation. The lock is held by one pooled connection for the whole run.
- **Edge case — photo cleanup and Cloudinary**: the lock is held for the whole run, network calls included (bethl's pattern has no early release); the default 10-minute bound covers 500 destroys. The hold sweep, every minute, is bounded at 50 s so a slow sweep never overlaps the next.
- **Stuck job**: Prisma rolls the lock's transaction back at `timeoutMs`; `idle_in_transaction_session_timeout` (local, `timeoutMs + 5 s`) makes Postgres end the connection if the process hangs; a crashed process frees it with its connection. The job's promise is not cancelled: past the bound, a slow run may overlap the next one (documented on `withCronLock`).
- **Result shape**: `withCronLock` returns `{ status: 'ran', result } | { status: 'skipped' }` (bethl: `T | null`), so « the other call returns skipped » is a value. The sweep keeps catching its own errors and returns `{ status: 'failed' }`.
- **Correlation**: each run gets its own `cron-<uuid>` request id through binah's `runWithRequestContext`, so log lines of two runs never mix.
- **ErrorReporter**: 14-01 has not landed when this story is written; the jobs' errors still reach Nest's scheduler log. When 14-01 lands second, it wires the reporter (its spec covers jobs) — noted for its implementer.
- **`StockHoldSweep` exported from `inventory/public`**: the two-instance e2e builds a second sweep on another client; tests may only import a module's public entry (dependency rule `inventory-public-only`).
- **Coverage spec scope**: a `@Cron` method must call `withCronLock(` in its own body (delegating to a helper that locks is flagged too: strict on purpose). 07-05's order-expiry sweep and any later `@Cron` must take a key in `CRON_LOCK`.

- Review round 1 (P2): an xact lock is freed at commit, so a fast job would let a late instance's same scheduled run take it again. Each run now keeps the lock at least `minHoldMs` from its start (`DEFAULT_MIN_HOLD_MS` = 30 s for the daily jobs, `STOCK_HOLD_SWEEP_MIN_HOLD_MS` = 5 s for the every-minute sweep), always below `timeoutMs` (checked) and the period. « Once » now holds for one scheduled run across instances whose clocks or start-up differ by less than the hold; a skipped call still returns at once. Rejected: a `cron_run (job, slot)` table (a migration, and a slot to derive per schedule, for jobs that are idempotent anyway).
- Review round 1 (P3): the photo cleanup stops destroying one minute before its lock's 10-minute bound (`DEADLINE_MARGIN_MS`, above the image client's 10 s per-call timeout); untried rows are counted `deferred`, left undated for the next run, so the lock transaction never closes under a running job.
- Error reporting of the jobs (14-01): whoever lands second wires `ErrorReporter` both inside `withCronLock` and in `StockHoldSweep.run`'s catch, which swallows its errors (`{status:'failed'}`); the same note is in 14-01's plan.

## Test Plan

- TDD: port bethl's spec (red); add the concurrency e2e on `binah_test` (two calls, one body run).
- Coverage spec over `@Cron` methods.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | one run of two | `apps/api/test/cron-lock.e2e-spec.ts::two sweeps, one run` (real `binah_test`, two clients) + `::one scheduled run, two instances a moment apart` (fast body, starts 100 ms apart: one run, one skip) + `apps/api/src/common/cron-lock.spec.ts::min hold` |
| 2 | timeout frees lock | `apps/api/test/cron-lock.e2e-spec.ts::timeout` (real Postgres: a stuck run's transaction times out, the next run takes the lock); bound passed to Prisma: `apps/api/src/common/cron-lock.spec.ts::timeout` |
| 3 | distinct class | `apps/api/src/common/cron-lock.spec.ts::own lock class` (named `*_LOCK_CLASS` constants and inline `pg_*advisory*_lock(<n>, …)` classes) |
| 4 | every cron wrapped | `apps/api/src/common/cron-lock-coverage.spec.ts::flags a @Cron method` + `::src: every @Cron method` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge. No migration.

## Review findings

### Round 1 — PASS (STANDARD), HEAD 5542646 — 0 P1

- [x] P2 apps/api/src/common/cron-lock.ts:55-71 — the xact lock is freed at commit, so two instances firing the same scheduled run a few ms apart both run it when the body is fast (the e2e only passes because the mocked body sleeps 500 ms; `sweep.run()` returns `ran` again right after) — fix: keep the lock transaction open until a minimum hold time after the start (e.g. ~30 s for daily jobs, ~5 s for the every-minute sweep, always below the period), and add an e2e with a fast body and starts staggered by ~100 ms expecting one run + one skip.
- [x] P3 apps/api/src/inventory/photo-cleanup.service.ts:23-24 — the 10-min bound does not "cover 500 destroys" (sequential loop, 10 s client timeout → ~83 min when Cloudinary is degraded; the lock tx rolls back at 10 min, then `withCronLock` throws "transaction already closed") — fix: stop the purge loop at a deadline (timeoutMs minus a margin, the rest waits for the next run); correct the comment.
- [x] P3 error reporting — `StockHoldSweep.run` catches its own errors (`{status:'failed'}`), so a reporter wired only in `withCronLock` would miss sweep failures — fix: keep the note here (whoever lands second wires ErrorReporter in `withCronLock` AND in the sweep's catch); the orchestrator adds the same note to 14-01's plan.
- [x] P3 apps/api/src/inventory/public/index.ts:29 — `StockHoldSweep` exported for the test only — fix: say so in the export comment (or build the second instance through the testing module).
- [x] P3 apps/api/src/common/cron-lock.spec.ts — the class scan only sees `*_LOCK_CLASS = <number>` — fix: also scan `pg_(try_)?advisory_(xact_)?lock\(\s*(\d+)` literals.

Round 1 fixes: `withCronLock` `minHoldMs` + e2e `one scheduled run, two instances a moment apart` and `a late instance still skips…` + unit `min hold` cases; photo purge `deadline` / `deferred` + e2e `a run past its deadline stops destroying`; ErrorReporter note in Decisions and in 14-01's plan; test-only comment on the `StockHoldSweep` export; class scan also reads inline lock classes.
