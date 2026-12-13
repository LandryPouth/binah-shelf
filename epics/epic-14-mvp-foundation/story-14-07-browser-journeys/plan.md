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
- **Projects**: `fr-390`, `fr-1440`, `en-390` (journey 1 only). Retries: 1 in CI (flaky fails), 0 locally.
- **`E2E_CHROMIUM` (local only)**: Playwright 1.66 wants its headless shell rev 1259, not on this machine and not downloaded by the run (agents use `cdt`); the env var points `launchOptions.executablePath` at a Chromium already installed (rev 1223 here). CI installs Playwright's own build and never sets it.
- **Empty cart first**: the reader's cart lives on the server and holds one shop; each order journey empties it through `DELETE /api/v1/cart`, so a journey's leftovers never change the next one.
- **Dependency rules**: `packages-no-database` exempts `packages/e2e-tests` (it prepares and reads `binah_e2e` through `pg`); a new rule `nothing-imports-e2e-tests` keeps every app and package from importing it, so the database never leaks to `apps/web` through it.
- **Seller accepts from the desk** (corrected after review round 1): the « À accepter » row carries « Accepter » (`parcels.tsx`); the journey clicks it in the order's row, then expects the row in « À préparer » with its « Préparer » link, and the order ACCEPTED in the database. An earlier version opened `/seller/orders/<ref>` on the false premise that the row was not actionable.
- **Device kept on hand-made contexts**: journey 2's reader and seller contexts take the project's viewport, `isMobile`, `hasTouch`, locale, user agent and scale, so `fr-390` is a phone there too.
- **Cart reached by its link**: after « Ajouter au panier » the page settles (network idle), then the visible cart link (header or tab bar) is clicked; a navigation dropped by the router's refresh is clicked once more, never retried in a loop.
- **Flaky = red in CI**: `retries: 1` collects a trace, `failOnFlakyTests` keeps a journey that passed only on retry from turning the job green (criterion 3).
- **API built to `dist-e2e`**: the run never rewrites the `dist/` a `pnpm dev` serves.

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
heavy pnpm run test:e2e:web   # one run at a time; binah_test is never the target, no flock
```

## Rollback

Revert the merge; drop the local `binah_e2e` database (human, if wanted).

## Review findings

### Round 1 — PASS (data safety, rules, workflow; 0 P1)
- [x] P2 packages/e2e-tests/tests/seller-accepts.spec.ts:24-27 — journey 2 opens the order by URL instead of clicking « Accepter » on the desk; the plan's premise (« the row is not a link ») is false (parcels.tsx:85 AcceptButton) — fix: click the row's Accepter on /seller/orders, expect PrepareLink « À préparer » + ACCEPTED status; correct the Decision — fixed: clicks Accepter in the row of « À accepter », expects the row in « À préparer » with « Préparer » + ACCEPTED; Decision corrected
- [x] P2 .dependency-cruiser.cjs:31-41 — rule `nothing-imports-e2e-tests` and the `packages-no-database` exemption untested — fix: fixtures apps/web/imports-e2e-tests.ts and packages/shared/imports-e2e-tests.ts + assertion in scripts/lint-deps.test.mjs — fixed: fixtures apps/web/imports-e2e-tests.ts, packages/shared/imports-e2e-tests.ts, packages/e2e-tests/prepares-its-database.ts + 3 tests in scripts/lint-deps.test.mjs (bench allowed, shared still refused)
- [x] P2 docs/DOGFOODING.md — no row for the `packages-no-database` exemption (RULES.md:144-147) — fix: row with the rule, the reason, the compensating rule — fixed: row of 2026-12-13
- [x] P3 seller-accepts.spec.ts:13,21 — newContext loses isMobile/hasTouch/locale/UA — fix: `{ ...info.project.use, storageState }` — fixed: viewport, isMobile, hasTouch, locale, userAgent, deviceScaleFactor, baseURL taken from the project
- [x] P3 fixtures/journeys.ts:56-58 — toPass around goto('/cart') retries any error for 30 s, never clicks the cart link — fix: wait for the cart count, click the header link; retry only on ERR_ABORTED, once — fixed: networkidle, click the visible cart link, a dropped navigation clicked once more
- [x] P3 the committed verify run is red, the green one untracked — fix: commit the green run — fixed: the green run committed with this round, the closing verify's too
- [x] P3 playwright.config.ts:23 — retries: 1 in CI turns flaky into green (criterion 3) — fix: failOnFlakyTests: true in CI — fixed: failOnFlakyTests: ci
- [x] P3 spec.md drifted (reset, seed accounts, command, flock) + binah_e2e grows + race between two runs on Page 237 — fix: amend the spec, document « one run at a time (heavy) » — fixed: spec amended (database never reset, accounts per run, command, no flock, flaky); conventions.md documents growth and one run at a time; config comment too
- [x] P3 fixtures/db-sql.spec.ts mirrors the SQL strings; assertE2eDatabase / withE2eDb untested end to end — fix: tests for rewrite→accepted, non-local refused after rewrite, withE2eDb refuses before connecting — fixed: assertE2eDatabase end to end (dev and binah_test rewritten and accepted, hosted refused after rewrite without the password, ?host= refused) and withE2eDb refusing before connecting (callback never called). The SQL itself stays proven by the E2E run
- [x] P3 harness vs running dev server (tsc rewrites apps/api/dist, next dev lock) + hosts postgres/binah-postgres accepted vs loopback in the seed — fix: separate build outDir (or documented), consistent host list — fixed: API built to apps/api/dist-e2e (ignored, excluded from lint:deps); the Next dev lock is documented (one run at a time, the run fails at start). [~] host list: kept in step with scripts/db-guard.mjs as its comment says (compose service names are local by definition); the seed's stricter loopback check still runs after, so the two never accept a remote host
