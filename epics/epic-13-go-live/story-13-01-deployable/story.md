# Story 13-01 — L'application se déploie

## Status: planned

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

- [ ] Given `NODE_ENV=production` and a required variable missing, When the API starts, Then it exits naming every missing variable; Given all present, Then it starts.
- [ ] Given a `process.env.X` read in `apps/api/src` or `apps/web` that is not in the lists, When the tests run, Then they fail naming `X`.
- [ ] Given `render.yaml`, When validated (`render blueprint validate` or the schema), Then it is valid, has no secret value, and its pre-deploy command is `prisma migrate deploy`.
- [ ] Given the seed run with `NODE_ENV=production`, or with a `DATABASE_URL` whose host equals `PRODUCTION_DB_HOST`, When started, Then it refuses.
- [ ] Given the CI, When a PR runs, Then both apps build in production mode.
- [ ] Given `docs/deployment.md`, When read, Then every variable of the lists appears once with its service, and the first deploy, migration, rollback and rotation sections exist.
- [ ] (once the preview accounts exist) Given the preview deployed from `develop`, When opened over HTTPS, Then the home loads from the preview API and database. *(browser proof, run only after the owner's to-do below)*

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Human to-do

- [ ] (before: deploy) Create the accounts: Vercel (project root `apps/web`), Render (blueprint from `render.yaml`), the database provider (production + preview), per Decisions; give the run access to the **preview** only.
- [ ] (before: deploy) Set every production variable of `docs/deployment.md` in Render and Vercel (secrets generated randomly, copied to the password manager).

## Result

### Rollback Notes

- Revert; config files only, and the start-up check.
