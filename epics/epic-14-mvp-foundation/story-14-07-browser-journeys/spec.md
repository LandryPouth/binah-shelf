# Story 14-07 — Les parcours clés testés dans un vrai navigateur, chaque nuit

## User Value

Every night, a real browser walks the journeys that make Binah work — a reader orders a book, the shop accepts it, the admin approves a new shop — at phone and desktop widths, in French and English. A break across modules (cart, holds, orders, seller pages) is seen the next morning, not by a pilot shop.

**Must land first:** stories 14-01 to 14-05 (the journeys cross them) and epic 07.

## Requirements

- New workspace package `packages/e2e-tests`, ported from bethl `packages/e2e-tests/{playwright.config.ts,package.json,tsconfig.json}` and `fixtures/{global-setup.ts,reset-e2e-db.ts,host-guard.ts,e2e-env.ts,auth.ts,db-sql.ts,test-data.ts}` (+ their specs `host-guard.spec.ts`, `e2e-env.spec.ts`, `db-sql.spec.ts`):
  - its **own database** `binah_e2e` (never `binah` nor `binah_test`), migrated and seeded by `global-setup`, reset between runs;
  - `host-guard`: refuses to run when the database host is not local (localhost, 127.0.0.1, ::1, the CI service) — never against a hosted Postgres;
  - API and web started by Playwright's `webServer` on their own ports, stopped after;
  - Chromium only; viewports 390×844 and 1440×900; locales `fr` and `en` (projects).
- Journeys (`tests/*.spec.ts`), using the seed's existing accounts (`test.reader@binah.local`, the Page 237 seller, the admin):
  1. reader: search « Les Impatientes » → book page → « Ajouter au panier » → `/cart` → checkout (pickup) → order awaiting payment, copy held;
  2. seller: the dev `order:mark-paid` fixture pays it → « Vos colis » → « Accepter » → « À préparer »; (14-05's email visible in the dev mail log, optional);
  3. admin: a pending shop in the moderation queue → approve → the shop page is public.
- Commands: `pnpm --filter e2e-tests test` locally (documented: run under `flock ~/.cache/binah-test-db.lock heavy`, servers started inside that command); `.github/workflows/e2e.yml` ported from bethl: nightly (`cron: "0 3 * * *"` UTC) and on manual dispatch, Postgres service, migrate, seed, Playwright, HTML report uploaded as artifact. Not on every PR (the CI time budget stays as today).
- No screenshot or report committed (`playwright-report/`, `test-results/` ignored).

## Acceptance Criteria

- [ ] Given `DATABASE_URL` pointing to a non-local host, when the E2E command starts, then it stops before any write with a clear message (host guard spec + run).
- [ ] Given a local run, when the suite finishes, then journeys 1–3 pass at 390 and 1440 px in fr, and journey 1 in en, and no server is left running.
- [ ] Given the workflow, when triggered manually on `develop`, then it runs on its own Postgres service and uploads the report; given a failing journey, then the job is red.
- [ ] Given `binah_test` used by a running Jest suite, when the E2E suite runs, then neither touches the other's database.

## Edge Cases

- Flaky waits: journeys wait on visible text and network idle, never fixed sleeps.
- The order's 15-minute hold must not expire during the run (fixture time or short run).

## UX

None.

## Out of Scope

Visual regression; mobile emulators; running on every PR; payment journeys (epic 08).
