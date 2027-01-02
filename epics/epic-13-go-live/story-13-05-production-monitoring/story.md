# Story 13-05 — On voit les pannes en production

## Status: done

Mode: **STANDARD** (configuration of 14-01's code, health endpoints, docs). Scout: no. Starts once **13-01** has landed.

- **Sentry** (EU region, 14-01's code unchanged): `SENTRY_DSN` (API) and `NEXT_PUBLIC_SENTRY_DSN` (web) per environment, `environment` = `preview` / `production`, `release` = the commit SHA (Render's and Vercel's variables), source maps uploaded at build with `SENTRY_AUTH_TOKEN` (build-time only, never shipped), sampling as 14-01 set it. Without a DSN nothing is sent (14-01, unchanged).
- **Alert rules** written in `docs/ops/alerts.md`: new issue in production, error rate spike, the cron jobs' failures (14-04's lock reports), WhatsApp send failures above a threshold (epic 11), backup failures (13-04). Created by the owner (or the run on his go) from the doc.
- **Health**: the API's `/health` (exists) gains a `deep` variant that checks the database with a 1 s timeout, used by Render; the web gets `/api/health` (no database). Both are excluded from the 14-03 limits and from logs at info level.
- **Uptime**: UptimeRobot monitors on both health endpoints and the home page (keyword check), alert contact = the owner; written in the doc, created with the `uptimerobot` CLI by the run **only on the owner's go** (production) — preview monitors may be created by the run.
- **Economical health check** (only if the database provider sleeps on its free plan, per Decisions): Render's health check uses the shallow `/health` so it never wakes the database; the deep check runs every 15 min from UptimeRobot only.
- `docs/ops/runbook.md` (fr): what each alert means and the first three things to check.

Files: `apps/api/src/health/*` (+ spec), `apps/web/app/api/health/route.ts` (+ test), build settings for source maps (`next.config`, API build), `render.yaml` (health path), `docs/ops/{alerts,runbook}.md`, `.env.example` entries.
Anchors: `instrument.ts`, `cron-lock-reporting.spec.ts`, `health`.
Avoid: changing 14-01's scrubbing (no personal data to Sentry).

## Acceptance Criteria

- [x] Given the preview with its DSN, When an error is thrown on purpose (dev route of 14-01, preview only), Then it reaches Sentry tagged `preview` with the commit SHA and a readable stack (source maps). Proven 01/01/2027: `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` set on Vercel Preview only, the build log says « Successfully uploaded source maps to Sentry », and the web probe's event (BINAH-WEB-2) is `preview` with its stack on `apps/web/app/api/sentry-probe/route.ts:13`; the API's probe (BINAH-API-6) is `preview`, release `b90daa94`, and the API's events of the same release name TypeScript files and lines (`src/shelf/shelf-alerts.sweep.ts:57`). Limit seen then: an API event lost its innermost frame, the probe's own line included. Fixed in story 13-07 (review round 1, P3-6): `reportableError` heads each stack with a line naming the type (`apps/api/src/common/reporting/error-reporter.spec.ts::the frames Sentry reads from a reportable error`); not yet seen on the preview, which gets it once 13-07 is merged into `develop`.
- [x] Given no DSN, When the API and the web run, Then nothing is sent (14-01's test still green).
- [x] Given the database down, When `/health?deep=1` is called, Then 503 within 1.5 s; `/health` still 200.
- [x] Given 200 health calls a minute, When made, Then none is refused by 14-03's limits and none is logged at info.
- [x] Given `docs/ops/alerts.md` and `runbook.md`, When read, Then each alert has its rule and its first checks.
- [x] Given the preview, When the run creates preview UptimeRobot monitors, Then they report up (proof in `## Result`). Monitors 805240092, 805240093 and 805240094 report up (01/01/2027).

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Decisions

- `/v1/health` no longer touches the database; `?deep=1` does (the story's variant). The earlier "database down → 503" test moved to `?deep=1`.
- The deep check has one connection of its own (`health/database-probe.ts`), not Prisma's pool: calls made while a query runs share its answer, so health calls can never hold more than one connection. It replaces Terminus' `PrismaHealthIndicator`, whose timeout leaves the query running on the app's pool.
- Render: `?deep=1` for production, the shallow path for the preview (the story's economical check, preview only per the epic). Assumption (owner absent): Render keeps the query string of `healthCheckPath`; its documentation says nothing either way (checked with `ctx7`, 30/12). If it drops it, the check is only shallow.
- Assumption (owner absent): the API uploads no source map. `start:prod` runs with `--enable-source-maps`, so stacks already name the TypeScript files: no token on Render, no new dependency. The web uploads its maps at build (14-01) and deletes them afterwards.
- Assumption (owner absent): the "dev route of 14-01" the first criterion names does not exist, and the preview refuses the dev routes. Added `GET /v1/health/sentry-probe` and `GET /api/sentry-probe`, which throw on the preview only (404 elsewhere). The API one is rate limited; the web one is not (the web has no limiter), so the preview gets a DSN key of its own with a Sentry rate limit (to-do). The web one is also a 404 on any Vercel production deployment.
- Without `NEXT_PUBLIC_SENTRY_ENVIRONMENT` the web takes `VERCEL_ENV` (`NEXT_PUBLIC_VERCEL_ENV` in the browser), then `NODE_ENV`.
- A successful health call writes no access line; a failed one still does, and a deep 503 is logged like any 5xx but not sent to Sentry (`ExpectedOutage`, review round 1): the route is public and unthrottled, and UptimeRobot reports the outage.
- Assumption (owner absent): alert thresholds 20 errors in 10 min and 5 WhatsApp failures in 1 h.

## Human to-do

- [ ] (before: deploy) Create the Sentry organisation in the EU region with projects `binah-api` and `binah-web`; set the two DSNs in Render and Vercel, and `SENTRY_AUTH_TOKEN` (project:releases scope), `SENTRY_ORG`, `SENTRY_PROJECT` in Vercel only (`docs/deployment.md`, « Surveillance »). Done for the preview (01/01/2027); production's values remain.
- [ ] (before: deploy) In Vercel, set `NEXT_PUBLIC_SENTRY_ENVIRONMENT` (`preview` on Preview, `production` on Production) and keep « Automatically expose System Environment Variables » ticked. Done on Preview (01/01/2027); Production remains.
- [ ] (before: deploy) In each Sentry project, create a second DSN key for the preview with a rate limit (*Client Keys (DSN)* → *Configure*), and use it on the preview only. The rate limit was asked through Sentry's API on 01/01/2027 and ignored (it stays empty), probably not offered on the free plan.
- [ ] (before: deploy) On GitHub, *Watch* → *Custom* → *Issues* on this repository: the backup alert (13-04) arrives that way.
- [x] (before: deploy) Create the UptimeRobot account and its alert contact (your email), and give the run its API key for the `uptimerobot` CLI.
- [x] (before: deploy) On the preview, open both `sentry-probe` addresses and check in Sentry the environment `preview`, the commit SHA and a readable stack (criterion 1). Done 01/01/2027 by the run.
- [x] (before: deploy) Once the preview is up, have the run create the preview UptimeRobot monitors, or create them, from `docs/ops/alerts.md` (criterion 6); check Vercel's preview protection lets them in. Done 01/01/2027: protection off, three monitors up.
- [ ] (before: deploy) Go for the run to create the production UptimeRobot monitors and Sentry alert rules from the docs (or create them yourself).
- [ ] (before: deploy) On the first deploy, check that Render's production health check path still ends with `?deep=1` and that no `.map` file is served by the Vercel build (neither could be checked without the accounts).

## Result

- `/v1/health` (shallow) and `/v1/health?deep=1` (database, 1 s), `/api/health` on the web; production Render check on `?deep=1`; no access line for a successful health call.
- Preview-only Sentry probes; API stacks mapped to TypeScript; web source maps deleted after upload (the SDK does this for the maps it turns on itself; the option only says it).
- After the closing verify, CI alone went red (PR 157): the deprecated option `deleteSourcemapsAfterUpload` prints a warning in CI, which breaks every test loading `next.config.ts`. Now `sourcemaps.delete`, with `apps/web/__tests__/next-config-quiet.test.ts`; targeted tests and typecheck run again, the full proof is the PR's CI.
- `docs/ops/alerts.md`, `docs/ops/runbook.md`, `docs/deployment.md` « Surveillance ». No migration, no CI change; no variable to type, one more Vercel platform variable read (`NEXT_PUBLIC_VERCEL_ENV`).
- Nothing was created at Sentry or UptimeRobot and nothing was sent to them.
- Checks (30/12): targeted unit tests of both apps; `binah-heavy … vitest --config ./vitest.config.e2e.ts test/health.e2e-spec.ts test/conventions.e2e-spec.ts test/error-reporting.e2e-spec.ts` 17/17; `pnpm run lint` (0 errors, `api:check` up to date); typecheck by the pre-commit hook; API and web builds. A built web server answered `/api/health` 200 `no-store`, the probe 404, `/fr` 200 containing « Binah Shelf » (API not running). A built API module threw with a frame on `src/prisma/prisma.service.ts`.
- Review round 1 (30/12): targeted unit tests of both apps, `health`, `conventions` and `error-reporting` e2e 17/17; the new or tightened tests were seen failing first (by breaking the code on purpose where the behaviour already existed).
- Not proven at closure: criteria 1 and 6 (no accounts, no preview); source map upload and deletion on Vercel (no token); Render's handling of `?deep=1`; a deep check against a Neon database waking from sleep, which may exceed 1 s and answer 503 once. On the preview (01/01/2027, story 13-07): criteria 1 and 6 proven (above).

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | Preview error reaches Sentry with SHA and readable stack | Out of the suite, on the preview (01/01/2027): BINAH-WEB-2 and BINAH-API-6, see the criterion. In the suite: `apps/api/test/health.e2e-spec.ts::the Sentry probe is a 404 outside the preview, a plain 500 on it`, `apps/web/__tests__/health-route.test.ts::the Sentry probe is a 404 unless the environment is the preview` |
| 2 | No DSN, nothing sent | `apps/api/src/instrument.spec.ts::starts nothing without SENTRY_DSN, even in production`, `apps/api/test/error-reporting.e2e-spec.ts::without SENTRY_DSN: the usual 500 envelope and no call to Sentry`, `apps/web/__tests__/sentry-scrub.test.ts::none without NEXT_PUBLIC_SENTRY_DSN: Sentry is never started` |
| 3 | Database down: deep 503 within 1.5 s, shallow 200 | `apps/api/test/health.e2e-spec.ts::database down: deep answers 503 within 1.5 s and says nothing of why, shallow stays 200`; hanging database: `apps/api/src/health/database-probe.spec.ts::answers down within 1.5 s when %s, on one connection however many calls` |
| 4 | 200 health calls: none refused, none logged at info | `apps/api/test/health.e2e-spec.ts::200 calls in a minute, shallow and deep: none refused, none logged; a failure is logged` |
| 5 | Each alert has its rule and first checks | Outside verify, by reading `docs/ops/alerts.md` and `runbook.md`; every section `alerts.md` points to exists (shell loop over its « … » references, 7/7 ok) |
| 6 | Preview monitors report up | Out of the suite (01/01/2027): UptimeRobot 805240092, 805240093, 805240094 up |

### Rollback Notes

- Unset the DSNs; revert the health changes.

## Test Exemption

Three tests of the base were renamed or moved by this story; none lost a check.

- `apps/api/src/common/config/env-list.spec.ts` « has a production service and a preview, both checked on /v1/health » → « has a production service checked with its database and a preview checked without it »: the two health paths now differ.
- `apps/api/test/health.e2e-spec.ts` « 200 when the database answers » → « 200 when the database answers, shallow and deep, with no version or other detail »: the database status is asserted on `?deep=1`.
- `apps/api/test/health.e2e-spec.ts` « 503 when db down… » → « database down: deep answers 503 within 1.5 s and says nothing of why, shallow stays 200 »: same 503, code, request id and no leak, on `?deep=1`.

## Review findings

### Round 1 — FAIL (two independent reviewers) — 0 P1, 4 P2, 9 P3

- [x] P2 story.md:52-76 — a botched insertion left a bogus « ## Result`). » heading and an older copy of Commands, Decisions and Human to-do that contradicts the real one (token on Render) — fix: delete that block; each heading once.
- [x] P2 story.md Human to-do — `NEXT_PUBLIC_SENTRY_ENVIRONMENT` (preview / production) and Vercel's « Automatically expose System Environment Variables » are missing: preview errors would be tagged production and the probe would answer 404 — fix: both in the to-do, a pointer to « Surveillance » in « Premier déploiement » step 3 of docs/deployment.md; fall back to `VERCEL_ENV` in the web code, with a test.
- [x] P2 docs/ops/alerts.md:34 — the backup alert needs GitHub « Watch → Custom → Issues », said in prose only — fix: a to-do line (before: deploy).
- [x] P2 docs/ops/alerts.md:39, story.md:49-50 — the UptimeRobot account and the alert contact are asked of nobody — fix: a to-do line (before: deploy).
- [x] P3 apps/web/app/api/sentry-probe/route.ts:8 — one hand-typed variable opens the probe in production — fix: 404 too when `VERCEL_ENV` is `production`; test.
- [x] P3 same route — no rate limit, and preview and production share one Sentry quota — fix: docs and to-do ask for a DSN key of its own for the preview, with a Sentry rate limit.
- [x] P3 apps/api/src/health/health.controller.ts:23,38 — every deep 503 is a Sentry event on an unthrottled public route: quota and « Pic d'erreurs » during an outage — fix: the health check's 503 is not reported to Sentry (UptimeRobot covers it), still logged; test.
- [x] P3 docs/ops/runbook.md:59-68 — in production a database outage also takes `/v1/health` down (Render stops routing, then restarts) — fix: check Neon first.
- [x] P3 docs/ops/runbook.md:74-75 — the home page answers 200 with the API down, so step « the API » is wrong — fix: drop it, and say which monitor sees an API outage.
- [x] P3 render.yaml:21 — « does not sleep for long » hides the cause — fix: the check keeps the database awake, at a cost.
- [x] P3 apps/api/test/health.e2e-spec.ts:58-59 — « a failed check is still logged » is tested with a POST 404 only — fix: assert the 503 access line in the database-down test.
- [x] P3 apps/api/src/health/database-probe.spec.ts:33-35 — the dropped connection and the recovery are not asserted — fix: count the sockets, add the recovery.
- [x] P3 apps/web/next.config.ts:50 — the comment credits this option with what the SDK already does — fix: correct the comment and Result, or remove the option.
