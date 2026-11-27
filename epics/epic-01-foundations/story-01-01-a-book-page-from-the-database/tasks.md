# Tasks — Story 01-01

## Status

in-progress

## Pre-Implementation

- [x] Read `RULES.md`, `docs/architecture.md`, this story's `spec.md` and `plan.md`
- [x] Read BeThl's root `package.json`, `turbo.json`, `compose.yaml`, `ci.yml`

## Implementation

- [x] Root tooling written for this project (`@binah/*`, port 5433, no "bethl", latest versions; done in the monorepo scaffold PR)
- [x] `apps/api`: Nest bootstrap, Prisma module, schema + migration, seed, `GET /v1/books/:slug`, OpenAPI export
- [x] `packages/openapi-client` generated; `packages/shared` money formatting
- [x] `apps/web`: `/books/[slug]` server page through the typed client
- [x] dependency-cruiser config from the epic Boundaries; `lint:deps` script
- [x] `ci.yml` with Postgres service
- [x] `.coding-flow/config.json` validation commands confirmed against the real scripts

## Validation

- [ ] Commands of `plan.md` green

## Result

- API: Prisma `Store`/`Book`/`Listing` + migration `20261127164125_init_catalog` (with CHECK constraints) + idempotent seed; `catalog` module serves `GET /v1/books/:slug` (200 / 404); `apps/api/openapi.json` exported from the compiled app.
- Client: `packages/openapi-client` types generated through `tools/openapi-typegen` (TypeScript 5 for the generator only); `createApiClient()`.
- Shared: `formatXaf()` (`7 500 F` with U+202F).
- Web: `/books/[slug]` server page through the typed client; `notFound()` on 404; French labels in `messages/fr.json`.
- Checks: boundary fixture test for `lint:deps` (rule widened to unresolved `@prisma/*`, `prisma`, `pg`), `scripts/check-project-name.mjs` in `pnpm lint`, `db-guard` tests; root `pnpm test` runs `scripts/*.test.mjs` after turbo.
- By hand: `pnpm db:up`, `db:migrate`, `db:seed` on the dev database; API on :8100 + `next dev` on :3100, page checked in Chrome (title, author, Page 237, `7 500 F`, Neuf; 404 for `/books/nope`). Only console error: missing favicon (story 01-02).
- Review round 1 (FAIL, 2 P1 + 6 P2) fixed: turbo now passes `DATABASE_URL`/`TEST_DATABASE_URL` to the API tests and the OpenAPI export (CI has no `.env`); unit tests never get a real database URL; `lint:deps` catches the generated Prisma client and other SQL drivers; `getBookPage`, `PrismaService` refusal and `db-guard` env-file reading are tested; AC6 wording amended to `docs/` and `epics/`.
- Remaining risk: the book page shows one listing (oldest with stock, else oldest). Business rule P5 (other shops only for the last copy or none left) is not applied yet — epic 06.
- Not run: CI on GitHub (runs on the PR).

### Rollback Notes

Revert the story's commits; drop the dev data with `pnpm db:reset` (local only, guarded).
