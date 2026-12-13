# Plan — Story 14-07

## Implementation Context

Bethl sources: `packages/e2e-tests/{playwright.config.ts,package.json,tsconfig.json,vitest.config.ts}`, `packages/e2e-tests/fixtures/{global-setup,reset-e2e-db,host-guard,e2e-env,auth,db-sql,test-data}.ts` and specs, `.github/workflows/e2e.yml`.

Binah targets: `packages/e2e-tests/**` (new), `pnpm-workspace.yaml`, root `package.json` (script `test:e2e:web`), `.github/workflows/e2e.yml`, `.gitignore`, the seed (`apps/api/prisma/seed*` — accounts already exist), `docs/conventions.md` (how to run).

Execution mode: `STANDARD` (test tooling only), but the host guard is TDD. Scout pre-step: no.

Port: bethl's local hosts list (`postgres`, `bethl-postgres`) → binah's; Prisma 7 migrate commands; binah's seed command; Next 16 dev server.

## Decisions

- **Own database `binah_e2e`**: the shared `binah_test` stays for Jest suites under flock; the E2E never borrows it.
- **Nightly, not per PR**: keeps PR CI time unchanged; a red night is fixed like a red CI.
- **No reset, ever** (implementation, 13/12): the spec's « reset between runs » would mean `prisma migrate reset` or `DROP DATABASE`, which the harness classes as destructive and leaves to the human. Instead `fixtures/prepare-e2e-db.ts` creates `binah_e2e` when missing, then `migrate deploy` and the seed (both idempotent); every run brings its own rows: new accounts, a new order per journey, a new shop application. The shared rows are topped up, never wiped: Page 237's pickup hours (all day, every day), its stock (20 free copies above the holds, with the stock movement, as the seed writes it). In CI the database is a fresh service each night.
- **Guard = host and name**: `e2eDatabaseRefusal` refuses a host that is not local (checked first, `?host=` refused like the seed does) and any database other than `binah_e2e`; the message names host and database, never the URL. Run by `prepare-e2e-db.ts` before any write, again when the Playwright config loads, and before every SQL fixture (`withE2eDb`). Criterion 4 follows: binah_test is never the target, so no `flock` on the test-database lock is needed.
- **Accounts new on every run** (Assumption (owner absent)): the seed has no accounts (spec assumed `test.reader@binah.local` and others). The global setup registers `e2e.<role>.<run>@binah.local` through the API with a random password kept in memory only (a literal password in the repo is refused by the pre-commit secret check, rightly), then sets the role and verified email in SQL and saves each account's cookies. This run's seller takes Page 237 over (one shop per account). Registering through the API and finding the rows in `binah_e2e` is also the proof that the API server writes there (the probe).
- **`test` vs `test:e2e`**: the package's `test` runs only the fixtures' unit specs (part of `pnpm run test`, verify and PR CI); the journeys are `test:e2e` (`pnpm run test:e2e:web` at the root), never in a PR's CI.
- **Labels from the catalogues**: the journeys read button names from `apps/web/messages/{fr,en}.json`, so one journey runs in both languages and a copy change does not break it.
- **Order journeys share one path**: journey 2 places its own order with the same helper as journey 1 (`placePickupOrder`), so each spec runs alone.
- **Projects**: `fr-390`, `fr-1440`, `en-390` (journey 1 only). Retries: 1 in CI, 0 locally.
- **`E2E_CHROMIUM` (local only)**: Playwright 1.66 wants its headless shell rev 1259, not on this machine and not downloaded by the run (agents use `cdt`); the env var points `launchOptions.executablePath` at a Chromium already installed (rev 1223 here). CI installs Playwright's own build and never sets it.
- **Empty cart first**: the reader's cart lives on the server and holds one shop; each order journey empties it through `DELETE /api/v1/cart`, so a journey's leftovers never change the next one.
- **Dependency rules**: `packages-no-database` exempts `packages/e2e-tests` (it prepares and reads `binah_e2e` through `pg`); a new rule `nothing-imports-e2e-tests` keeps every app and package from importing it, so the database never leaks to `apps/web` through it.
- **Seller opens the order by URL**: the desk row shows the ref but is not a link; the journey checks the ref is on the desk, then opens `/seller/orders/<ref>`.

## Test Plan

- TDD: port `host-guard.spec.ts`, `e2e-env.spec.ts`, `db-sql.spec.ts` (red), then the fixtures.
- Run the three journeys locally under `heavy`, then trigger the workflow once by dispatch.

## Acceptance Traceability

- AC1 (non-local `DATABASE_URL` stops before any write): `packages/e2e-tests/fixtures/e2e-env.spec.ts::refuses a hosted database before anything else, without printing the URL`
- AC2 (journeys 1–3 at 390/1440 fr, journey 1 en): `packages/e2e-tests/tests/reader-orders.spec.ts::a reader orders a book for pickup and the copy is held`
- AC3 (manual dispatch on develop, own Postgres, report uploaded, red on failure): `.github/workflows/e2e.yml::journeys`
- AC4 (`binah_test` and the E2E suite never share a database): `packages/e2e-tests/fixtures/e2e-env.spec.ts::refuses binah_test`

Journeys 2 and 3 of AC2: `tests/seller-accepts.spec.ts::the shop accepts a paid order and it waits to be prepared` and `tests/admin-approves.spec.ts::the admin approves a pending shop and its page goes public`. Host parsing behind AC1: `fixtures/host-guard.spec.ts`.

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run test
flock ~/.cache/binah-test-db.lock heavy pnpm --filter e2e-tests test
```

## Rollback

Revert the merge; drop the local `binah_e2e` database (human, if wanted).
