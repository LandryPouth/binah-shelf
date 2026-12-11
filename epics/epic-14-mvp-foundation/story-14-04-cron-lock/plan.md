# Plan — Story 14-04

## Implementation Context

Bethl sources: `apps/api/src/common/cron-lock.ts`, `apps/api/src/common/cron-lock.spec.ts`.

Binah targets: `apps/api/src/common/cron-lock.ts` + spec, the four cron services named in spec.md and any `@Cron` added by epic 07, `apps/api/src/common/cron-lock-coverage.spec.ts`.

Execution mode: `STANDARD`. Scout pre-step: no.

Port: Prisma 7 client import (`generated/client` path in binah), ESM `.js` imports, binah's request-context for log correlation if present in `common/logging`.

## Decisions

- **Two-key advisory lock in its own class**, like `cart-lock.ts` and the shelf: no collision with any other lock.
- **Skip, not wait**: the other instance's run already does the work.

## Test Plan

- TDD: port bethl's spec (red); add the concurrency e2e on `binah_test` (two calls, one body run).
- Coverage spec over `@Cron` methods.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | one run of two | `apps/api/test/cron-lock.e2e-spec.ts::two sweeps, one run` |
| 2 | timeout frees lock | `apps/api/src/common/cron-lock.spec.ts::timeout` |
| 3 | distinct class | `apps/api/src/common/cron-lock.spec.ts::own lock class` |
| 4 | every cron wrapped | `apps/api/src/common/cron-lock-coverage.spec.ts` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge. No migration.
