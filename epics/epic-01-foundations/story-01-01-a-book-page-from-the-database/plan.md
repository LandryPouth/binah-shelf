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

- install/migrate/seed — `apps/api/test/books.e2e-spec.ts::seed exists: the seeded book is in the database with its listing` (the global setup runs `prisma migrate deploy` and `prisma db seed` on a fresh `binah_test`); `pnpm db:up && pnpm db:migrate && pnpm db:seed` also run by hand on the dev database (outside verify)
- GET 200 — `apps/api/test/books.e2e-spec.ts::returns the seeded book with its listing`
- GET 404 — `apps/api/test/books.e2e-spec.ts::404 on unknown slug`
- web page — `apps/web/__tests__/book-page.test.tsx::shows title store price` (mocked client); real API + `next dev` checked in Chrome on `/books/les-impatientes` (outside verify)
- boundary — `scripts/lint-deps.test.mjs::lint:deps fails when apps/web imports the database client, naming the rule`
- no reference name — `scripts/check-project-name.test.mjs::flags a file whose content names the reference project`, and `scripts/check-project-name.mjs` run by `pnpm run lint`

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
