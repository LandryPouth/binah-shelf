# Story 13-01 — L'application se déploie

## Status: in-progress

Mode: **STANDARD** (configuration and docs; one start-up check in code). Scout: yes — every `process.env` read in `apps/api` and `apps/web`, and every `.env.example`.

After this story, anyone with the accounts can deploy Binah Shelf from the guide, and the run can stand up a **preview** environment with its own database.

- **Variables, one list.** `apps/api/src/common/config/env.ts` lists every API variable (name, required in production or not, secret or not, default in development) and validates them at start: production refuses to start naming each missing or malformed variable (the rule `payment.config.ts` and `common/phone-messages` already follow, now in one place; those modules keep their own checks and are listed). Same for the web's server variables (`apps/web/lib/env.ts`), and `NEXT_PUBLIC_*` checked at build. `.env.example` files are regenerated from the lists and a test fails when a variable is read but not listed.
- **API on Render.** `render.yaml` (blueprint): web service from the monorepo (Node 24, pnpm, `pnpm --filter api build`), health check path `/health`, `preDeployCommand` = `prisma migrate deploy` (never `migrate dev` or `reset`), region per the decision below; no secret in the file (`sync: false`).
- **Web on Vercel.** `apps/web/vercel.json` and the project settings written in the guide (root `apps/web`, build through turbo, function region next to the API, `NEXT_PUBLIC_API_URL` per environment; previews never point at production).
- **Preview environment.** A `preview` Render service and a preview database (a branch or a separate instance per the provider decision), its own `NEXT_PUBLIC_API_URL`, seeded by `pnpm --filter api db:seed`; the seed refuses to run in production mode or against the host named by `PRODUCTION_DB_HOST`.
- **`docs/deployment.md`** (fr): architecture, services, regions, every variable by service, first deploy step by step, a migration's path (PR → develop → release → `migrate deploy`), rollback (redeploy the previous build; a migration is rolled forward or by its `.down.sql`, never `reset`), rotating each secret (and what it breaks: `HANDOVER_CODE_SECRET` changes live codes, 09-01).
- CI: a job that builds both apps in production mode with the example variables (no deploy).

Files: `apps/api/src/common/config/*` (+ specs), `apps/web/lib/env.ts` (+ test), `render.yaml`, `apps/web/vercel.json`, `apps/api/prisma/seed.ts` (production guard), `.env.example` files, `docs/deployment.md`, `.github/workflows/ci.yml`.
Anchors: `process.env`, `payment.config`, `createPhoneCodeSender`, `instrument.ts`.
Avoid: changing any default behaviour in development; secrets in any committed file.

## Acceptance Criteria

- [x] Given `NODE_ENV=production` and a required variable missing, When the API starts, Then it exits naming every missing variable; Given all present, Then it starts.
- [x] Given a `process.env.X` read in `apps/api/src` or `apps/web` that is not in the lists, When the tests run, Then they fail naming `X`.
- [x] Given `render.yaml`, When validated (`render blueprint validate` or the schema), Then it is valid, has no secret value, and its pre-deploy command is `prisma migrate deploy`.
- [x] Given the seed run with `NODE_ENV=production`, or with a `DATABASE_URL` whose host equals `PRODUCTION_DB_HOST`, When started, Then it refuses.
- [x] Given the CI, When a PR runs, Then both apps build in production mode.
- [x] Given `docs/deployment.md`, When read, Then every variable of the lists appears once with its service, and the first deploy, migration, rollback and rotation sections exist.
- [ ] (once the preview accounts exist) Given the preview deployed from `develop`, When opened over HTTPS, Then the home loads from the preview API and database. *(browser proof, run only after the owner's to-do below)*

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Decisions

- **Preview in development mode** (Assumption (owner absent)). The other modules already refuse a production start without Meta, Resend and the five Cloudinary variables, so a preview in `NODE_ENV=production` would need the production accounts. `binah-api-preview` runs `NODE_ENV=development` on the production build: codes, links and WhatsApp messages go to Render's logs, the admin second factor uses the test key, translation is fake. Demo data only; 13-06 can revisit once Meta's test number exists.
- **Production = not development or test**, as every API module already reads it (an unset `NODE_ENV` counts as production), not only `NODE_ENV=production`.
- **The check runs first**: `startup-check.ts` is `main.ts`'s first import, so it runs before `instrument.ts` and before any module throws on the first variable it lacks.
- **`.env.example` stay hand-written** (Assumption (owner absent)): their French explanations are the developers' guide; the tests check them against the lists both ways instead of regenerating them. `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` was in the web example but read nowhere: removed.
- **The table in `docs/deployment.md` is generated from the lists** (descriptions in English, as in the code); the guide's prose is French.
- **How reads are found** (`scripts/env-reads.mjs`): `process.env.X`, `env.X`, `env['X']`, `helper(env, 'X')`, `limitFrom('X')`, `ipLimit('X')`, and names in `…VARIABLES` / `…KEYS` / `…OPT_IN` constants. A new way of reading a name held elsewhere needs its pattern there (said in the file).
- **Node 22**, not 24: `.nvmrc` and `engines` say 22; Render reads `.nvmrc`.
- **Health path `/v1/health`** (the global prefix), not `/health`.
- **Free preview has no pre-deploy** (Render refuses it on the free plan): its migrations run in the start command. Production keeps `preDeployCommand`.
- **`SEED_ALLOW_PRODUCTION` kept** (existing, tested): the seed still refuses `NODE_ENV=production` without it; the new rule is absolute — the host named by `PRODUCTION_DB_HOST` is refused whatever flag is set.
- **Web check at build only**: Vercel gives the build and the functions the same variables, so `next.config.ts` checks them when `VERCEL` is set (API_URL and EDGE_PROXY_SECRET on every deployment, NEXT_PUBLIC_SITE_URL on production). Off Vercel nothing is checked (local and CI builds keep the defaults).
- **turbo strict env**: the web build only sees declared variables, so `@binah/web#build` declares them (API_URL, EDGE_PROXY_SECRET, NEXT_PUBLIC_*, VERCEL*, SENTRY_*); a test keeps it in step with the list.
- **`apps/web/app/sentry-tunnel/`** is written by `@sentry/nextjs` when a build runs with `VERCEL` set (its managed tunnel route): ignored in git.
- **Dev routes behind `BINAH_DEV_ROUTES=1`** (review round 1, P1): development mode alone no longer opens `/v1/dev/whatsapp`, since the preview runs it on a public address. Chosen over `@Roles('admin')` (the dev page has no admin session) and over a production-mode preview (needs every production account). Tests open them on their own; developers add the flag to apps/api/.env (`.env.example` says so). Never in render.yaml; the preview check refuses it.
- **The preview check** (`previewProblems`, keyed on `SENTRY_ENVIRONMENT=preview`, any NODE_ENV) runs before the preview's migrations: it is the guard that keeps a pasted production URL from being migrated by develop.
- **One endpoint comparison** (`database-host.ts`): Neon's `-pooler` host and the direct one are the same database; the seed, the dev scripts and the preview all compare through it.
- **Remote bases need `PRODUCTION_DB_HOST`** (review round 1, P2), instead of an unset NODE_ENV refusing every seed: local seeding keeps working without NODE_ENV, and no machine reaches a remote base without knowing which one is production.
- **Preview keys generated by Render**, not the development fallbacks committed in the public repository; cookies are `Secure` whenever the site is https.
- TDD order: the list and check were written just before their tests in the first commit; the seed rule was test-first (red, then green).

## Review findings

### Round 1 — FAIL (deploy, security, guards) — 2 P1

- [x] P1 render.yaml:13,16,20-21 — Render builds with NODE_ENV=production, so `pnpm install` skips devDependencies (turbo, typescript, @nestjs/cli, prisma, tsx): build and `migrate deploy` fail — fix: `pnpm install --frozen-lockfile --prod=false` (both services); CI `production-build` (.github/workflows/ci.yml:62-72) sources `ci/production.example.env` BEFORE `pnpm install` so it reproduces Render.
  - Fixed: both `buildCommand`s use `pnpm install --frozen-lockfile --prod=false`; the CI job sources the example env, asserts `NODE_ENV=production`, then installs with render.yaml's line. Test: `env-list.spec.ts::installs the devDependencies…`. Measured with pnpm 10.13.1 (the repo's): a scratch install under NODE_ENV=production kept devDependencies even without the flag, so the failure may not reproduce on this pnpm; the explicit flag is kept so the build never depends on it.
- [x] P1 render.yaml:90-91 + apps/api/src/notifications/dev-whatsapp.controller.ts:39-118 — public preview in NODE_ENV=development exposes unauthenticated `GET /v1/dev/whatsapp` (all simulated outgoing messages) and `POST /v1/dev/whatsapp/events` (replay STOP/status for any user) — fix: dev routes behind an explicit flag off by default and never set in render.yaml (or admin-only), with a test; preview also gets `secureCookies` from the FRONTEND_URL scheme and its own `SECOND_FACTOR_KEY`, `PHONE_CODE_PEPPER`, `HANDOVER_CODE_SECRET` (`generateValue: true`); decision recorded in ## Decisions.
  - Fixed: `devRoutesOpen()` (dev-whatsapp.controller.ts): tests, or development with `BINAH_DEV_ROUTES=1`; never in render.yaml, and the preview's start-up check refuses it. `secureCookies` true for an https `FRONTEND_URL` in development too. The preview gets `SECOND_FACTOR_KEY`, `PHONE_CODE_PEPPER`, `HANDOVER_CODE_SECRET` with `generateValue: true`. Tests: `notifications-webhook.e2e-spec.ts::dev outbox refused in development unless BINAH_DEV_ROUTES=1`, `identity.spec.ts::uses Secure cookies for an https site in development too…`, `env-list.spec.ts::never opens the dev routes, and gives the preview its own keys…`, `env.spec.ts::names a missing site address, production host or database, and a dev-routes flag`.
- [x] P2 apps/api/prisma/seed.ts:409-411 — seed guard compares the host exactly; Neon's pooled host `ep-xxx-pooler.…` bypasses `PRODUCTION_DB_HOST=ep-xxx.…` — fix: compare the Neon endpoint id with `-pooler` stripped; test in test/seed-guard.e2e-spec.ts.
  - Fixed: `common/config/database-host.ts` (`databaseEndpoint`, `sameDatabaseEndpoint`, `connectionHost`), used by the seed, the dev-script guard and the preview check. Tests: `database-host.spec.ts`, `seed-guard.e2e-spec.ts::never seeds production through its pooled host either`, `dev-script-guard.spec.ts::with the opt-in, refuses … production in either spelling`.
- [x] P2 render.yaml:84 — preview runs `prisma migrate deploy` at start with a hand-pasted DATABASE_URL: pasting the prod URL migrates prod on every develop commit — fix: the preview start refuses when the DB host matches `PRODUCTION_DB_HOST` (same endpoint comparison), with a test.
  - Fixed: the preview's `startCommand` runs `node apps/api/dist/common/config/startup-check.js` before `prisma migrate deploy`; with `SENTRY_ENVIRONMENT=preview` the check (`previewProblems`) refuses a `DATABASE_URL` on `PRODUCTION_DB_HOST` (either spelling), a missing `PRODUCTION_DB_HOST` or `FRONTEND_URL`, and `BINAH_DEV_ROUTES`. Tests: `env.spec.ts::the preview start-up check…` (4) and `::exits with 1 as the preview on the production database…` (real process), `env-list.spec.ts::runs the preview start-up check before its migrations…`.
- [x] P2 apps/api/src/common/config/env.ts:194 — `TRANSLATION_PROVIDER=deepl` with empty `DEEPL_API_KEY` passes the start-up check then throws in translation.config.ts:42 (criterion 1 « naming every missing variable ») — fix: conditional rules (DEEPL_API_KEY required when provider=deepl; all-or-none groups: WhatsApp templates, Google pair, Facebook pair), with tests.
  - Fixed: `REQUIRED_WHEN` (DEEPL_API_KEY when TRANSLATION_PROVIDER=deepl) and `ALL_OR_NONE` (7 WhatsApp templates, Google pair, Facebook pair) in `productionProblems`. Tests: `env.spec.ts::requires DEEPL_API_KEY when TRANSLATION_PROVIDER is deepl`, `::names every missing member of a half-filled all-or-none set`, `::checks nothing conditional in development and tests`.
- [x] P2 apps/api/prisma/seed.ts:396 — criterion 4 only partly met: unset NODE_ENV + SEED_ALLOW=1 on a remote host seeds when PRODUCTION_DB_HOST is missing, against the « unset = production » decision — fix: treat unset as production in `seedRefusal`/`devScriptRefusal` (or reword criterion and Decisions honestly); move the `PRODUCTION_DB_HOST` to-do to `before: next-story`.
  - Fixed without making an unset NODE_ENV refuse local seeding (developers seed their local base): a remote database is seeded, or reached by a dev script, only when `PRODUCTION_DB_HOST` is set and different. So an unset NODE_ENV + `SEED_ALLOW=1` on a remote host is refused. Tests: `seed-guard.e2e-spec.ts::refuses a remote database while PRODUCTION_DB_HOST is unset, whatever NODE_ENV says`, `dev-script-guard.spec.ts::with the opt-in, refuses a remote database while PRODUCTION_DB_HOST is unset…`. To-do moved to `before: next-story`.
- [x] P3 render.yaml (prod) — no slot for the 7 `WHATSAPP_TEMPLATE_*` vars; say in docs/deployment.md and Human to-do that notifications are SKIPPED · NOT_CONFIGURED until set.
  - Fixed: said in docs/deployment.md (Premier déploiement, step 2) and a Human to-do; not added to render.yaml (all seven or none: they come once Meta approves the templates).
- [x] P3 preview without FRONTEND_URL — check it too when `SENTRY_ENVIRONMENT=preview`.
  - Fixed: part of `previewProblems` (above).
- [~] P3 env.spec.ts:86 — « Then it starts » proven by startup-check alone, not the real API start — accepted by the reviewer.
- [~] proof-scan [high] broken imports `./env.js`, `startup-check.js` — false positives (NodeNext resolves .js→.ts); « unbound » criteria — scanner does not read the numbered traceability list.

### Round 2 — PASS (fresh reviewer, full diff) — 0 P1

- [ ] P2 apps/api/src/common/config/database-host.ts:9-18 (+ env.ts:292-298, seed.ts:408-410, dev-script-guard.ts:29-31) — `PRODUCTION_DB_HOST` given as `host:5432`, a full `postgresql://…` URL or `https://…` silently disables the three guards — fix: normalise once in database-host.ts (`://` → `new URL(v).hostname`, strip `:port`, else refuse non-hostname `/^[a-z0-9.-]+$/i`), « malformed » problem in preview check, seed and dev scripts; tests for the 3 forms.
- [ ] P2 docs/deployment.md:158-170, render.yaml:20,84, apps/api/prisma.config.ts — `prisma migrate deploy` through Neon's `-pooler` URL fails (advisory lock, P1002) — fix: guide says explicitly DATABASE_URL = direct string (no `-pooler`) for both services, or a `DIRECT_DATABASE_URL` for migrations listed in env.ts, .env.example, render.yaml and the guide.
- [ ] P3 story.md › Decisions « Preview in development mode » — still says the admin second factor uses the test key — fix: align with « Preview keys generated by Render ».
- [ ] P3 story.md › Human to-do `BINAH_DEV_ROUTES=1` — wrong timing, local action the run does itself — fix: uncomment `BINAH_DEV_ROUTES=1` in apps/api/.env.example:146 and turn the to-do into a run step at land (orchestrator adds it to the main checkout's apps/api/.env).
- [ ] P3 render.yaml:20 — prod preDeploy migrates before checking variables — fix: `node apps/api/dist/common/config/startup-check.js && … prisma migrate deploy`.
- [ ] P3 apps/web/lib/env.ts:96-111 — nothing refuses a Vercel Preview build pointing at the production API — fix: optional `PRODUCTION_API_URL` refused when `VERCEL_ENV=preview` with a test, or state the limit in Decisions.

## Acceptance Traceability

1. `apps/api/src/common/config/env.spec.ts::exits with 1 under NODE_ENV=production, naming every missing variable` + `::goes on when every required variable is present` + `::names every required variable missing, in one refusal` + `::requires DEEPL_API_KEY when TRANSLATION_PROVIDER is deepl` + `::names every missing member of a half-filled all-or-none set`; the preview: `::the preview start-up check…` + `::exits with 1 as the preview on the production database…`
2. `apps/api/src/common/config/env-list.spec.ts::names every variable the API code reads` + `apps/web/__tests__/env-list.test.ts::names every variable the web code reads` (scanner: `scripts/env-reads.test.mjs`)
3. `apps/api/src/common/config/env-list.spec.ts::holds no secret value…` + `::migrates production with prisma migrate deploy…` + `::installs the devDependencies the build and the migrations need…` + `::runs the preview start-up check before its migrations…` + `::never opens the dev routes, and gives the preview its own keys…`; out of the suite: `render blueprints validate render.yaml` (18/12) answers only `need_payment_info` (the account has no card for the Starter plan); a copy on the free plan answers only « pre-deploy command is not supported for free tier services » — no schema error.
4. `apps/api/test/seed-guard.e2e-spec.ts::never seeds the production database host, whatever flag is set` + `::refuses production even with SEED_ALLOW=1…` + `::refuses a remote database while PRODUCTION_DB_HOST is unset…` + `::never seeds production through its pooled host either` + `apps/api/src/common/config/database-host.spec.ts`
5. `.github/workflows/ci.yml` job `production-build` (installs after sourcing the production example, as Render builds); proven locally before round 1 (out of the suite) by the same build under `heavy` with `--force`: 6/6 tasks built, start-up check passes. First run on GitHub when the PR opens.
6. `apps/api/src/common/config/env-list.spec.ts::lists each API variable once in docs/deployment.md…` + `apps/web/__tests__/env-list.test.ts::lists each web variable once…`
7. Not yet: waits for the owner's accounts (Human to-do below); browser proof by 13-06.

## Human to-do

- [ ] (before: deploy) Create the accounts: Vercel (project root `apps/web`), Render (blueprint from `render.yaml`), the database provider (production + preview), per Decisions; give the run access to the **preview** only.
- [ ] (before: deploy) Set every production variable of `docs/deployment.md` in Render and Vercel (secrets generated randomly, copied to the password manager).
- [ ] (before: deploy) Add a payment card to Render (the `binah-api` Starter plan; `render blueprints validate` answers `need_payment_info` until then).
- [ ] (before: next-story) For the preview: a Neon branch `preview`, then the Blueprint's preview variables (`DATABASE_URL` of the branch, `PRODUCTION_DB_HOST`, `FRONTEND_URL` = Vercel's develop URL, `EDGE_PROXY_SECRET`, `CLOUDINARY_CLOUD_NAME`, `OPEN_LIBRARY_CONTACT`) and Vercel's Preview variables (`API_URL` of `binah-api-preview`, `EDGE_PROXY_SECRET`); then give the run access to the preview only (criterion 7).
- [ ] (before: next-story) Note the production database host (without `-pooler`) and set `PRODUCTION_DB_HOST` on every machine that seeds or runs a dev script against a remote base, and in the preview service on Render (its start refuses to run without it).
- [ ] (later) When Meta has approved the seven message templates, add all seven `WHATSAPP_TEMPLATE_*` to `binah-api` on Render together (until then WhatsApp messages other than codes are « SKIPPED · NOT_CONFIGURED »).
- [ ] (later) On your machine, add `BINAH_DEV_ROUTES=1` to apps/api/.env to keep the dev WhatsApp outbox page (/dev/whatsapp) working.

## Result

- Lists: `apps/api/src/common/config/env.ts` (API_ENV, start-up check), `apps/web/lib/env.ts` (WEB_ENV, Vercel build check); `startup-check.ts` first import of `main.ts`; `next.config.ts` calls the web check.
- Deploy files: `render.yaml`, `apps/web/vercel.json`, `turbo.json` (`@binah/web#build` env), `ci/production.example.env` (placeholders), CI job `production-build`, `docs/deployment.md`, `apps/api` script `db:seed`.
- Seed: `PRODUCTION_DB_HOST` refused whatever flag.
- Tests run (targeted): `vitest run src/common/config` (api, 17), `vitest run --config vitest.config.e2e.ts test/seed-guard.e2e-spec.ts` (8), web `vitest run __tests__/env-list.test.ts` (10), `node --test scripts/*.test.mjs` (121); typecheck of api and web; oxlint of the touched files; production build of both apps under `heavy` with the example variables.
- Not run: the story's verify (at closure); criterion 7 (preview accounts).
- Risk: the scanner is pattern-based (see Decisions); the preview runs in development mode.

### Rollback Notes

- Revert; config files only, and the start-up check.
