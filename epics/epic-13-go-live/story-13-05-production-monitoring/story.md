# Story 13-05 — On voit les pannes en production

## Status: in-progress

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

- [ ] Given the preview with its DSN, When an error is thrown on purpose (dev route of 14-01, preview only), Then it reaches Sentry tagged `preview` with the commit SHA and a readable stack (source maps).
- [ ] Given no DSN, When the API and the web run, Then nothing is sent (14-01's test still green).
- [ ] Given the database down, When `/health?deep=1` is called, Then 503 within 1.5 s; `/health` still 200.
- [ ] Given 200 health calls a minute, When made, Then none is refused by 14-03's limits and none is logged at info.
- [ ] Given `docs/ops/alerts.md` and `runbook.md`, When read, Then each alert has its rule and its first checks.
- [ ] Given the preview, When the run creates preview UptimeRobot monitors, Then they report up (proof in `## Result`).

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Human to-do

- [ ] (before: deploy) Create the Sentry organisation in the EU region with projects `binah-api` and `binah-web`; give the DSNs and a `SENTRY_AUTH_TOKEN` (project:releases scope) for Render and Vercel.
- [ ] (before: deploy) Go for the run to create the production UptimeRobot monitors and Sentry alert rules from the docs (or create them yourself).

## Result

### Rollback Notes

- Unset the DSNs; revert the health changes.
