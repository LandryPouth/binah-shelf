# Plan — Story 14-07

## Implementation Context

Bethl sources: `packages/e2e-tests/{playwright.config.ts,package.json,tsconfig.json,vitest.config.ts}`, `packages/e2e-tests/fixtures/{global-setup,reset-e2e-db,host-guard,e2e-env,auth,db-sql,test-data}.ts` and specs, `.github/workflows/e2e.yml`.

Binah targets: `packages/e2e-tests/**` (new), `pnpm-workspace.yaml`, root `package.json` (script `test:e2e:web`), `.github/workflows/e2e.yml`, `.gitignore`, the seed (`apps/api/prisma/seed*` — accounts already exist), `docs/conventions.md` (how to run).

Execution mode: `STANDARD` (test tooling only), but the host guard is TDD. Scout pre-step: no.

Port: bethl's local hosts list (`postgres`, `bethl-postgres`) → binah's; Prisma 7 migrate commands; binah's seed command; Next 16 dev server.

## Decisions

- **Own database `binah_e2e`**: the shared `binah_test` stays for Jest suites under flock; the E2E never borrows it.
- **Nightly, not per PR**: keeps PR CI time unchanged; a red night is fixed like a red CI.

## Test Plan

- TDD: port `host-guard.spec.ts`, `e2e-env.spec.ts`, `db-sql.spec.ts` (red), then the fixtures.
- Run the three journeys locally under `heavy`, then trigger the workflow once by dispatch.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | host guard | `packages/e2e-tests/fixtures/host-guard.spec.ts` |
| 2 | journeys locally | `packages/e2e-tests/tests/{reader-orders,seller-accepts,admin-approves}.spec.ts` (run recorded in tasks.md) |
| 3 | nightly workflow | `.github/workflows/e2e.yml` dispatch run URL in tasks.md |
| 4 | separate databases | `packages/e2e-tests/fixtures/e2e-env.spec.ts::refuses binah_test` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run test
flock ~/.cache/binah-test-db.lock heavy pnpm --filter e2e-tests test
```

## Rollback

Revert the merge; drop the local `binah_e2e` database (human, if wanted).
