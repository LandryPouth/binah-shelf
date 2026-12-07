# Tasks — Story 05-06

## Status

planned

## Pre-Implementation

- [ ] Stories 05-02 and 04-10 on `develop` (both landed when planned); merge `develop` first
- [ ] Targeted discovery: re-list every writer of `Listing` and `Store` (`rg -n 'listing\.(create|update|delete)|UPDATE "Listing"|INSERT INTO "Listing"|DELETE FROM "Listing"|store\.(create|update)|UPDATE "Store"' apps/api/src --glob '!**/generated/**'`), and compare with spec.md Requirements; any new one goes into the writer test
- [ ] Read `search.service.ts` (`search`, `bookCtes`, `facetCtes`, `pageCtes`, `afterCursor`), `in-stock-copies.ts`, the p95 test, and migration `20261202130000_book_editions` (trigger and `search_path` pattern)
- [ ] Baseline on the CI fixture: `EXPLAIN (ANALYZE, BUFFERS)` of `rayonAlone`, `rayonNewest`, `cityPriceDesc`, and the p95 annotation, via `heavy` with `CI=true`; record in Result
- [ ] Pick the migration timestamp after every landed one

## Implementation

- [ ] Failing tests first: the equivalence test (criterion 5), the writer test (criteria 2, 4, 7), the migration test (criterion 6), `summary-writes.spec.ts`
- [ ] Migration `<timestamp>_book_stock_summary`: both tables (and their Prisma models), `binah_refresh_book_stock` (lock class 506 in key order, then offer rows, then book rows; schema-qualified, fixed `search_path`), the statement-level triggers on `Listing` (insert, update, delete) and `Store` (status, city), the backfill; rollback file in `apps/api/prisma/rollbacks/`
- [ ] The summary path in `SearchService.search` (no words, no price, no shop), the test-only switch to the per-copy path; comments in `in-stock-copies.ts` and the new fragment file naming the SQL twin
- [ ] The opposite-order carts test: if it deadlocks, `reserve` in one statement (or retry once on 40P01) — record which in Decisions
- [ ] p95 test: one `BUDGET_MS = 100`, the « occasion in a city » no-word case, the title and comment updated
- [ ] `pnpm run generate:api`: no diff in `apps/api/openapi.json` or the client (no contract change)

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [ ] p95: two consecutive green `CI=true` runs of `search.e2e-spec.ts` with both `heavy` slots free; after numbers, `EXPLAIN`s and the A/B (60 interleaved runs, same answers) recorded in Result
- [ ] The PR's CI green, the p95 step included (criterion 1 is proven there)
- [ ] No `cdt` check needed: no screen changes (state it in Result)

## Decisions

See `plan.md` `## Decisions` (triggers on `Listing` and `Store`; two summary tables; the scope of the fast path; per-book lock in key order; backfill in the migration). Record here what the implementation changes or settles (the deadlock remedy, any fallback for the city case, measured numbers that drove a choice).

## Result

### Rollback Notes
