# Story 13-07 — La préview en ligne, de bout en bout

## Status: blocked

**Blocked on the owner's accounts** (13-01's `## Human to-do`: Vercel, Render with a payment card, Neon and its `preview` branch). Nothing here can be tried without them.

Mode: **STRICT** (the journeys' remote mode writes to a hosted database). Scout: yes (the journeys' fixtures, which write SQL). Starts once **13-06** has landed and the accounts exist.

- **Deploy and seed**: the run deploys `develop` to the preview by following `docs/deployment.md`, seeds it with `db:seed` (never `seed:demo`, never a copy of production data), and sets its Sentry DSN (13-05).
- **Remote mode of the journeys**: `packages/e2e-tests` starts no local server and runs 14-07's journeys against the preview. Its fixtures write SQL: only to a database host named in an explicit allow-list, never `PRODUCTION_DB_HOST` (direct or `-pooler`). Without that mode switched on, the suite stays local-only as today. The accounts it creates get random secrets: nothing written in this public repository opens an account on the preview.
- **Walk**: the flows of 13-06's local rehearsal with `cdt` at 390 px and 1440 px in `/fr` and `/en`. Codes and links are read in Render's logs. Findings become fixes in their own PRs.
- **Guide dry run**: every step 13-06 marked not tried is tried, and `docs/deployment.md` corrected.
- **Monitors**: the three preview monitors of `docs/ops/alerts.md`.
- Vercel protects preview URLs with a login by default: the journeys and the monitors need the automation bypass, or the protection turned off (owner's decision below).

Files: `packages/e2e-tests/` (config, `fixtures/`), `docs/deployment.md`, `docs/ops/alerts.md`, preview seed adjustments.
Anchors: `playwright.config.ts` (`webServer`), `fixtures/e2e-env.ts`, `fixtures/host-guard.ts`, `apps/api/src/common/config/database-host.ts`.
Avoid: any production action; a secret, a database URL or an account's password in the repository or in a public log.

## Acceptance Criteria

- [ ] Given the owner's accounts, When `docs/deployment.md` is followed for the preview, Then the site and the API answer on HTTPS with their security headers, seeded with demo data only.
- [ ] Given the remote mode, When the database host is not in its allow-list, or is `PRODUCTION_DB_HOST` in either spelling, Then the suite refuses before writing anything (proven by tests); without the remote mode, a non-local database is still refused.
- [ ] Given the preview, When 14-07's journeys run against it, Then they pass (proof: run link in `## Result`).
- [ ] Given the preview at 390 px and 1440 px in `/fr` and `/en`, When the run walks the flows with `cdt`, Then no console error, no CSP violation, and each flow ends as expected (findings listed with their fix PRs).
- [ ] Given `docs/deployment.md` after the dry run, When `## Result` is read, Then each preview step of the guide is listed with what was done and its outcome, and every step that had to be added or changed is in the guide.
- [ ] Given the preview, When a monitored address stops answering, Then its UptimeRobot monitor alerts the owner (three monitors created, and one made to fail on purpose: the alert received, proof in `## Result`).

## Commands

```
pnpm run lint
pnpm run test
```

## Human to-do

- [ ] (before: deploy) Décider : lancer sans paiement (il faut alors un nouvel interrupteur « paiement fermé », aucun n'existe) ou attendre MMGate (epic 08).
- [ ] (before: deploy) Décider : l'adresse de la préview est publique, ou protégée par la connexion Vercel (réglage par défaut).

## Result

### Rollback Notes

- The remote mode is test code; the preview services can be deleted without touching production.
