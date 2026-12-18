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
- TDD order: the list and check were written just before their tests in the first commit; the seed rule was test-first (red, then green).

## Review findings

### Round 1 — FAIL (deploy, security, guards) — 2 P1

- [ ] P1 render.yaml:13,16,20-21 — Render builds with NODE_ENV=production, so `pnpm install` skips devDependencies (turbo, typescript, @nestjs/cli, prisma, tsx): build and `migrate deploy` fail — fix: `pnpm install --frozen-lockfile --prod=false` (both services); CI `production-build` (.github/workflows/ci.yml:62-72) sources `ci/production.example.env` BEFORE `pnpm install` so it reproduces Render.
- [ ] P1 render.yaml:90-91 + apps/api/src/notifications/dev-whatsapp.controller.ts:39-118 — public preview in NODE_ENV=development exposes unauthenticated `GET /v1/dev/whatsapp` (all simulated outgoing messages) and `POST /v1/dev/whatsapp/events` (replay STOP/status for any user) — fix: dev routes behind an explicit flag off by default and never set in render.yaml (or admin-only), with a test; preview also gets `secureCookies` from the FRONTEND_URL scheme and its own `SECOND_FACTOR_KEY`, `PHONE_CODE_PEPPER`, `HANDOVER_CODE_SECRET` (`generateValue: true`); decision recorded in ## Decisions.
- [ ] P2 apps/api/prisma/seed.ts:409-411 — seed guard compares the host exactly; Neon's pooled host `ep-xxx-pooler.…` bypasses `PRODUCTION_DB_HOST=ep-xxx.…` — fix: compare the Neon endpoint id with `-pooler` stripped; test in test/seed-guard.e2e-spec.ts.
- [ ] P2 render.yaml:84 — preview runs `prisma migrate deploy` at start with a hand-pasted DATABASE_URL: pasting the prod URL migrates prod on every develop commit — fix: the preview start refuses when the DB host matches `PRODUCTION_DB_HOST` (same endpoint comparison), with a test.
- [ ] P2 apps/api/src/common/config/env.ts:194 — `TRANSLATION_PROVIDER=deepl` with empty `DEEPL_API_KEY` passes the start-up check then throws in translation.config.ts:42 (criterion 1 « naming every missing variable ») — fix: conditional rules (DEEPL_API_KEY required when provider=deepl; all-or-none groups: WhatsApp templates, Google pair, Facebook pair), with tests.
- [ ] P2 apps/api/prisma/seed.ts:396 — criterion 4 only partly met: unset NODE_ENV + SEED_ALLOW=1 on a remote host seeds when PRODUCTION_DB_HOST is missing, against the « unset = production » decision — fix: treat unset as production in `seedRefusal`/`devScriptRefusal` (or reword criterion and Decisions honestly); move the `PRODUCTION_DB_HOST` to-do to `before: next-story`.
- [ ] P3 render.yaml (prod) — no slot for the 7 `WHATSAPP_TEMPLATE_*` vars; say in docs/deployment.md and Human to-do that notifications are SKIPPED · NOT_CONFIGURED until set.
- [ ] P3 preview without FRONTEND_URL — check it too when `SENTRY_ENVIRONMENT=preview`.
- [~] P3 env.spec.ts:86 — « Then it starts » proven by startup-check alone, not the real API start — accepted by the reviewer.
- [~] proof-scan [high] broken imports `./env.js`, `startup-check.js` — false positives (NodeNext resolves .js→.ts); « unbound » criteria — scanner does not read the numbered traceability list.

## Acceptance Traceability

1. `apps/api/src/common/config/env.spec.ts::exits with 1 under NODE_ENV=production, naming every missing variable` + `::goes on when every required variable is present` + `::names every required variable missing, in one refusal`
2. `apps/api/src/common/config/env-list.spec.ts::names every variable the API code reads` + `apps/web/__tests__/env-list.test.ts::names every variable the web code reads` (scanner: `scripts/env-reads.test.mjs`)
3. `apps/api/src/common/config/env-list.spec.ts::holds no secret value…` + `::migrates production with prisma migrate deploy…`; out of the suite: `render blueprints validate render.yaml` (18/12) answers only `need_payment_info` (the account has no card for the Starter plan); a copy on the free plan answers only « pre-deploy command is not supported for free tier services » — no schema error.
4. `apps/api/test/seed-guard.e2e-spec.ts::never seeds the production database host, whatever flag is set` + `::refuses production even with SEED_ALLOW=1…`
5. `.github/workflows/ci.yml` job `production-build`; proven locally (out of the suite) by the same command under `heavy` with `--force`: 6/6 tasks built, start-up check passes. First run on GitHub when the PR opens.
6. `apps/api/src/common/config/env-list.spec.ts::lists each API variable once in docs/deployment.md…` + `apps/web/__tests__/env-list.test.ts::lists each web variable once…`
7. Not yet: waits for the owner's accounts (Human to-do below); browser proof by 13-06.

## Human to-do

- [ ] (before: deploy) Create the accounts: Vercel (project root `apps/web`), Render (blueprint from `render.yaml`), the database provider (production + preview), per Decisions; give the run access to the **preview** only.
- [ ] (before: deploy) Set every production variable of `docs/deployment.md` in Render and Vercel (secrets generated randomly, copied to the password manager).
- [ ] (before: deploy) Add a payment card to Render (the `binah-api` Starter plan; `render blueprints validate` answers `need_payment_info` until then).
- [ ] (before: next-story) For the preview: a Neon branch `preview`, then the Blueprint's preview variables (`DATABASE_URL` of the branch, `FRONTEND_URL` = Vercel's develop URL, `EDGE_PROXY_SECRET`, `CLOUDINARY_CLOUD_NAME`, `OPEN_LIBRARY_CONTACT`) and Vercel's Preview variables (`API_URL` of `binah-api-preview`, `EDGE_PROXY_SECRET`); then give the run access to the preview only (criterion 7).
- [ ] (later) Note the production database host and set `PRODUCTION_DB_HOST` on every machine that runs the seed.

## Result

- Lists: `apps/api/src/common/config/env.ts` (API_ENV, start-up check), `apps/web/lib/env.ts` (WEB_ENV, Vercel build check); `startup-check.ts` first import of `main.ts`; `next.config.ts` calls the web check.
- Deploy files: `render.yaml`, `apps/web/vercel.json`, `turbo.json` (`@binah/web#build` env), `ci/production.example.env` (placeholders), CI job `production-build`, `docs/deployment.md`, `apps/api` script `db:seed`.
- Seed: `PRODUCTION_DB_HOST` refused whatever flag.
- Tests run (targeted): `vitest run src/common/config` (api, 17), `vitest run --config vitest.config.e2e.ts test/seed-guard.e2e-spec.ts` (8), web `vitest run __tests__/env-list.test.ts` (10), `node --test scripts/*.test.mjs` (121); typecheck of api and web; oxlint of the touched files; production build of both apps under `heavy` with the example variables.
- Not run: the story's verify (at closure); criterion 7 (preview accounts).
- Risk: the scanner is pattern-based (see Decisions); the preview runs in development mode.

### Rollback Notes

- Revert; config files only, and the start-up check.
