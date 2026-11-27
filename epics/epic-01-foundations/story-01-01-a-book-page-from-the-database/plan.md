# Plan — Story 01-01

## Implementation Context

Likely files: root `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `.nvmrc`, `compose.yaml`, `scripts/db-guard.mjs`, `.dependency-cruiser.cjs`, `.github/workflows/ci.yml`; `apps/api/{src/main.ts,src/app.module.ts,src/prisma,src/catalog,prisma/schema.prisma,prisma/seed.ts,test/}`; `apps/web/{app/books/[slug]/page.tsx,lib/api.ts}`; `packages/shared/src/money.ts`; `packages/openapi-client/`.

Reference sources (read to learn what is needed; configs are rewritten, not copied): `~/dev/saas/bethl/{package.json,pnpm-workspace.yaml,turbo.json,compose.yaml,scripts/db-guard.mjs,.github/workflows/ci.yml}`, `bethl/apps/api/{nest-cli.json,tsconfig*.json,eslint.config.mjs,src/main.ts,src/prisma,src/health}`, `bethl/apps/web/{next.config.mjs,tsconfig.json,eslint.config.mjs,vitest.config.ts}`, `bethl/packages/{openapi-client,shared}`.

Execution mode: `STANDARD`. Scout pre-step: `no`.

Avoid: BeThl modules property, visit, agent, geo, clips, chat, socket, cloudinary (later epic), Sentry (01-05 wires logs only).

## Technical Notes

- Always the latest stable versions, no pin to BeThl's: ranges are `^latest` at install time and renewed with `pnpm up --latest`. BeThl is a reference for what to install, not for versions. Breaking majors are absorbed in the setup, not avoided (e.g. Prisma 8 has no `generate` step; TypeScript 7 needs typescript-eslint's TS 6 API until it supports it).
- `catalog` module owns Book; Listing and Store live in it for now — splitting into `listings`/`stores` modules happens in epics 03–04 when they gain behaviour (record this in Decisions).
- Integration tests run on a real Postgres (`binah_test` database), never mocks for Prisma.

## Decisions

- Start from BeThl's script names and CI shape (same agent habits), but write every config for this project with the official generators (shadcn init/add, Prisma, Next) and current docs; do not copy BeThl's files.
- Port 5433 to run alongside BeThl's Postgres.
- `catalog` owns Book, and for now Listing and Store; they become their own modules in epics 03–04 when they gain behaviour.
- `GET /v1/books/:slug` returns the book with **one** listing (`listing`, the oldest, or `null`), not a list: which shop a page shows (rule P5) is epic 06's decision. Internal ids never leave the API (tested).
- The database holds the listing rules it can: `priceXaf > 0` and `quantity >= 0` are CHECK constraints in the first migration.
- `/v1` comes from one `configureApp()` shared by `main.ts`, the tests and the OpenAPI export, so all three see the same routes.
- TypeScript 7 (`tsc`) emits decorator metadata (`design:paramtypes` checked in `dist/`); Vite 8 reads `emitDecoratorMetadata` from tsconfig, so Vitest needs no SWC plugin (constructor injection works in the e2e tests).
- The OpenAPI export runs on the compiled API (`tsc` then `node dist/openapi/export.js`), because Node's type stripping and esbuild do not emit decorator metadata. `PrismaService` connects lazily, so the export needs no database.
- `openapi-typescript` needs the TypeScript 5 compiler API, absent from TypeScript 7.0 (it returns in 7.1). A pnpm override does not reach a peer dependency, so `tools/openapi-typegen` is a private workspace package that pins `typescript@^5` for the generator alone. Remove it once openapi-typescript runs on the workspace TypeScript.
- `packages/shared` and `packages/openapi-client` are consumed as source by bundlers, so their relative imports end in `.ts` (`allowImportingTsExtensions`; `.js` breaks Turbopack). The API keeps `.js` (compiled ESM).
- `prisma.config.ts` reads `process.env.DATABASE_URL ?? ''` instead of `env()`: `prisma generate` runs at `postinstall`, before any `.env` exists, and needs no database.
- Seed and the test DB: the seed runs with `tsx` (Node's type stripping does not map the generated client's `.js` imports to `.ts`). `pnpm test` runs the API e2e suite on `<db>_test` (created, migrated and seeded by `test/global-setup.ts`, after `db-guard`), never on the dev database.
- `db-guard` treated a missing `DIRECT_URL` as an error, which blocked `db:migrate`; it is now checked only when set (tested).
- The "no reference project name" check skips planning documents (`docs/`, `epics/`), which cite it as a source; it covers every other tracked file, paths included. It is named `scripts/check-project-name.mjs` rather than `check-no-bethl.mjs`, since a file named after the project would fail its own check.

## Test Plan

- Unit: `packages/shared/src/money.test.ts` (formatting).
- Integration: `apps/api/test/books.e2e-spec.ts` (200 and 404 on the seeded DB).
- Web: `apps/web/__tests__/book-page.test.tsx` renders title, store, price from a mocked client response.
- Boundary: a fixture import checked by `lint:deps` (or a dependency-cruiser test config).

## Acceptance Traceability

| Criterion | Proof |
|---|---|
| 1. install, db:up, migrate, seed; seed book exists | `apps/api/test/books.e2e-spec.ts::seed exists: the seeded book is in the database with its listing` (global setup runs `prisma migrate deploy` + `prisma db seed` on a fresh `binah_test`); `pnpm db:up && pnpm db:migrate && pnpm db:seed` also run by hand on the dev database (outside verify) |
| 2. GET 200 with title, author, Page 237, 7500, condition, quantity 3 | `apps/api/test/books.e2e-spec.ts::returns the seeded book with its listing` |
| 3. unknown slug → 404 | `apps/api/test/books.e2e-spec.ts::404 on unknown slug` |
| 4. page shows Les Impatientes, Page 237, 7 500 F | `apps/web/__tests__/book-page.test.tsx::shows title store price` and `apps/web/__tests__/books-client.test.ts::returns null when the API answers 404`; real API + `next dev` checked in Chrome (outside verify) |
| 5. web importing the database fails lint:deps naming the rule | `scripts/lint-deps.test.mjs::lint:deps fails when apps/web imports @prisma/client, naming the rule` (+ generated client and SQL driver cases) |
| 6. no reference-project name outside docs/ and epics/ | `scripts/check-project-name.test.mjs::flags a file whose content names the reference project`, and `scripts/check-project-name.mjs` run by `pnpm run lint` |

## Commands

```bash
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Greenfield: revert the story branch.

## Review findings

### Round 1 — FAIL (adversarial, 2 P1)

- [x] P1 `turbo.json` (task `test`) — turbo strict env drops `DATABASE_URL`/`TEST_DATABASE_URL`; in CI (no `.env`) `apps/api/vitest.config.ts` throws "DATABASE_URL is missing" before any test — fix: declare `env: ["DATABASE_URL","TEST_DATABASE_URL"]` on `test`, `passThroughEnv: ["DATABASE_URL"]` on `generate:openapi`; load `testDatabaseUrl()` only in the e2e config so unit tests need no database. Prove it with `env -u` / no `.env` run of `pnpm turbo run test --filter @binah/api` (DATABASE_URL exported only in the shell). — done: `env` on `test`, `passThroughEnv` on `generate:openapi`; unit config uses a closed-port URL and no longer loads the test database; regression `scripts/turbo-env.test.mjs`.
- [x] P1 `.dependency-cruiser.cjs:11,48` — `exclude: generated/` removes generated modules from the graph, so `apps/web` importing `../api/src/generated/prisma/client`, `@prisma/client/runtime` or `postgres` passes `lint:deps` — fix: drop `generated` from `exclude` (use `doNotFollow` if needed), widen the unresolved pattern to `^(@prisma/.+|prisma|pg|postgres|pg-.+|drizzle-orm.*|kysely|@neondatabase/.+)$`, and add fixtures in `scripts/lint-deps.test.mjs` for the relative generated-client import and `postgres`. — done: generated code moved from `exclude` to `doNotFollow`, rule lists Prisma, Neon, pg, postgres, drizzle, kysely, mysql, sqlite (resolved or bare; regexes kept safe-regex compliant); fixtures for the generated client and `postgres` in `scripts/lint-deps.test.mjs`.
- [x] P2 `spec.md:15,36` — AC6 says "outside `docs/`" but the check also exempts `epics/` (planning files cite the reference project by design) — fix: amend requirement and AC6 to "outside `docs/` and `epics/`", decision already in Decisions (orchestrator: accepted, not a product rule). — done: requirement and AC6 amended (`docs/` and `epics/`).
- [x] P2 `apps/api/src/prisma/prisma.service.ts:10` — edge case "DATABASE_URL missing → clear refusal" untested — fix: unit test constructing `PrismaService` without the variable. — done: `src/prisma/prisma.service.spec.ts`.
- [x] P2 `apps/web/lib/books.ts:10-13` — 404→null / error→throw untested (page test mocks it) — fix: test `getBookPage` with an injected `fetch`. — done: `getBookPage(slug, client)` with an injectable client; `__tests__/books-client.test.ts` (200, 404, 500).
- [x] P2 `apps/api/src/books/books.service.ts:22-24` — oldest listing chosen even at quantity 0 — fix: prefer listings with `quantity > 0` (then oldest), test it; P5 rule stays for epic 06, note the remaining risk in Result. — done (file is `src/catalog/books.service.ts`): oldest listing with stock, else oldest; e2e `prefers a listing with stock over an older sold-out one`; P5 risk noted in Result.
- [x] P2 `plan.md` Acceptance Traceability — bullets not bound to criteria by the proof scan — fix: use the format the scan reads (one row per criterion in order, see `node ~/.claude/workflows/lib/proof-scan.mjs` source for the expected shape); if the tool cannot read a reasonable format, add a row to `docs/DOGFOODING.md`. — done: traceability is now a table, one row per criterion in order.
- [x] P2 `scripts/db-guard.test.mjs:12` — depends on the local `apps/api/.env` (`DIRECT_URL`) — fix: make the guard's env source injectable or run the test with an isolated cwd/env. — done: `checkDatabaseTargets(env, envFile)` exported and tested with its own files; the command keeps reading `apps/api/.env` only (no env override that could bypass the guard).

### Round 2 — PASS (fresh adversarial reviewer, 0 P1)

- [x] P2 `.dependency-cruiser.cjs:4-25` — transitive bypass: `apps/web` → `@binah/shared` → `pg` passes `lint:deps` — fix: forbid database drivers from `packages/` too (or `reachable: true`), add a transitive fixture to `scripts/lint-deps.test.mjs`; consider widening the driver list (`@supabase/`, `@vercel/postgres`, `knex`, `typeorm`, `sequelize`, `@libsql/`, `mongodb`).
- [x] P2 `apps/web/__tests__/books-client.test.ts:14-20` — fixture shape stale vs DTO (`listing.store`) — fix: type the fixture as `BookPage` so typecheck catches drift.
- [x] P2 `apps/api/src/catalog/books.service.ts:25` — ties on `createdAt` non-deterministic — fix: `orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]`.
- [x] P2 `scripts/db-guard.mjs:25` — `[::1]` hostname keeps brackets, IPv6 loopback refused — fix: strip brackets, test it.
- [x] P2 `turbo.json` test task — e2e results cached though DB state/.env are not in the hash — fix: `cache: false` for the API test task (or a separate uncached e2e task).
- [x] P2 small — `.coding-flow/runs/` would trip `check-project-name` if committed: exclude it; dedupe the DATABASE_URL check (`main.ts` vs `prisma.service.ts`) only if trivial. — done: `.coding-flow/runs/` allowed (tested); `main.ts` check removed, `PrismaService` refuses at boot with the same message (checked by hand from a directory without `.env`).
