# Tasks — Story 05-06

## Status

in-progress

## Pre-Implementation

- [x] Stories 05-02 and 04-10 on `develop` (both landed when planned); merge `develop` first
- [x] Targeted discovery: re-list every writer of `Listing` and `Store` (`rg -n 'listing\.(create|update|delete)|UPDATE "Listing"|INSERT INTO "Listing"|DELETE FROM "Listing"|store\.(create|update)|UPDATE "Store"' apps/api/src --glob '!**/generated/**'`), and compare with spec.md Requirements; any new one goes into the writer test
- [x] Read `search.service.ts` (`search`, `bookCtes`, `facetCtes`, `pageCtes`, `afterCursor`), `in-stock-copies.ts`, the p95 test, and migration `20261202130000_book_editions` (trigger and `search_path` pattern)
- [x] Baseline on the CI fixture: `EXPLAIN (ANALYZE, BUFFERS)` of `rayonAlone`, `rayonNewest`, `cityPriceDesc`, and the p95 annotation, via `heavy` with `CI=true`; record in Result
- [x] Pick the migration timestamp after every landed one

## Implementation

- [x] Failing tests first: the equivalence test (criterion 5), the writer test (criteria 2, 4, 7), the migration test (criterion 6), `summary-writes.spec.ts`
- [x] Migration `<timestamp>_book_stock_summary`: both tables (and their Prisma models), `binah_refresh_book_stock` (lock class 506 in key order, then offer rows, then book rows; schema-qualified, fixed `search_path`), the statement-level triggers on `Listing` (insert, update, delete) and `Store` (status, city), the backfill; rollback file in `apps/api/prisma/rollbacks/`
- [x] The summary path in `SearchService.search` (no words, no price, no shop), the test-only switch to the per-copy path; comments in `in-stock-copies.ts` and the new fragment file naming the SQL twin
- [x] The opposite-order carts test: if it deadlocks, `reserve` in one statement (or retry once on 40P01) — record which in Decisions
- [x] p95 test: one `BUDGET_MS = 100`, the « occasion in a city » no-word case, the title and comment updated
- [x] `pnpm run generate:api`: no diff in `apps/api/openapi.json` or the client (no contract change)

## Validation

- [x] Commands of `plan.md` green, via `heavy`
- [x] p95: two consecutive green `CI=true` runs of `search.e2e-spec.ts` with both `heavy` slots free; after numbers, `EXPLAIN`s and the A/B (60 interleaved runs, same answers) recorded in Result
- [ ] The PR's CI green, the p95 step included (criterion 1 is proven there)
- [x] No `cdt` check needed: no screen changes (state it in Result)

## Decisions

See `plan.md` `## Decisions` (triggers on `Listing` and `Store`; two summary tables; the scope of the fast path; per-book lock in key order; backfill in the migration). Record here what the implementation changes or settles (the deadlock remedy, any fallback for the city case, measured numbers that drove a choice).

Settled by the implementation (07/12/2026):

- **Deadlock remedy: both.** The opposite-carts test, written first, deadlocked on round 0 (40P01) with one `UPDATE` per line. `reserve` now applies its lines in ONE statement (`UPDATE "Listing" l … FROM unnest(ids, quantities)`), so the trigger locks the cart's books in one ordered pass: rounds 0–9 green. A residual case remained, found by ten more rounds where each cart first expires an overdue hold of its own first copy: the expiry refreshes that book in its own statement before the holds' statement, so two such carts can still cross (round 10: 40P01). Remedy: `onceMoreIfCrossed` (`inventory/stock-holds.service.ts`) runs `reserve`'s transaction, and each sweep batch's, once more when Postgres broke a deadlock against it (`crossedAnotherTransaction`, 40P01/40001), never in a loop. 20 rounds green, three repeated runs.
- **Lock keys folded onto 1024 values** (plan: `hashtext(bookId)`): one statement over every book (the p95 fixture's `createMany` of 20 000 copies, the backfill, a big shop's approval) would take 20 000 advisory locks; Postgres' shared lock table holds `max_locks_per_transaction × max_connections` = 64 × 100 here and on CI's default image, so the fixture would fail « out of shared memory ». Key = `hashtext(bookId::text) & 1023`, still taken in key order; two books sharing a key only wait for each other.
- **A refresh recomputes whole books**, not offer keys (plan: `binah_refresh_book_stock(book_ids, offer_keys …)`): a book has a handful of copies, and one function argument keeps the triggers and the backfill on one path. `coverPriceXaf` left out of `BookStockSummary`: it is `minPriceXaf` by definition.
- **No fallback needed for the city case** (plan Technical Notes, step 4): the per-offer grouping keeps `cityPriceDesc` and `usedInCity` under 100 ms (Result).
- **Bits stay in enum order in the tables; the search re-maps per value, not per book**: `facetCtes` takes the mask of each value (`enumBit`, a scalar subquery evaluated once) on the rows-per-book path. A per-row re-map (12 shifted terms per book) cost ~16 ms of the 56.
- **Tests go through public surfaces**: dependency-cruiser's `*-public-only` rules cover `test/`, so the writer test drives the HTTP routes (correction, listings, shop review, storefront) and `inventory/public`'s `StockHolds`, and reads inside each write's transaction through the app's own database client wrapped by the test (`overrideProvider(PrismaService)`).
- **Equivalence walk bounded**: page 1, page 2 and the last page by number, and up to five cursor pages per filter and sort. With `CI=true` the p95 test runs first and its 20 000 books stay until `afterAll`, so a full cursor walk was 800 pages per case (20 s timeouts).

Settled by the independent review's fixes (07/12/2026, no P1, 2 P2 and 6 P3, all fixed in the story's still unmerged migration, edited in place):

- **P2-1, a shop's approval racing a copy's write: the copy's trigger locks its shops FOR SHARE.** The shop's trigger chose its books from a snapshot missing a copy's uncommitted write, while that copy's refresh read the shop's old status (a Listing write takes only FOR KEY SHARE on "Store", which a status UPDATE's FOR NO KEY UPDATE does not wait for): a book left out of the no-word search, or a shop no longer approved kept in it, until the next write. `binah_listing_stock_changed` now takes `FOR SHARE` on the changed copies' shops, in id order, before refreshing. That conflicts with the status UPDATE either way, and whichever waits re-reads, since every statement of the functions takes a fresh snapshot under READ COMMITTED. The order is the same everywhere: copies, then shops, then book keys. A per-shop advisory lock was not chosen because the shop UPDATE already holds its row lock before its trigger runs, so a row lock is the one both sides already meet on. Test: three two-session interleavings (copy then approval, approval then copy, copy then an approved shop leaving), each asserting the second WAITS. It fails without the lock (« the approval waits for the copy write: expected false to be true »), checked by swapping the function out on the test database.
- **P2-2, cycles across multi-statement writes: `reserve` takes every lock up front.** New `public.binah_lock_book_stock(listing_ids)`: the copies' shops FOR SHARE, then their books' keys, in order. `reserve` calls it right after locking its copies, before the expiry and the holds, as does the sweep's batch; their later statements only take again what they hold. The key loop moved into `public.binah_lock_book_keys(uuid[])`, shared with the refresh. `onceMoreIfCrossed` moved to `common/errors/crossed-transaction.ts`, with an optional `orElse`. Shop decisions (approve, refuse, send back) run once more on 40P01/40001. A listing edit runs once more and, crossing again, answers 409 `REFERENCE_DECIDED` as before: a lost summary-lock race no longer turns straight into that error.
- **Residual contention, accepted.** Writes that touch the same book key (1024 keys, so unrelated books sometimes share one) wait for each other for the length of a refresh (a few ms). A big shop's approval holds many keys for its transaction. Writes that do not pre-lock (one statement each: a correction, a listing edit) cannot form a cycle with each other. Against a multi-statement transaction that does not pre-lock (a future one) they would be broken by Postgres and retried once. Every caller that can meet this (reserve, sweep, shop decisions, listing edits) retries once, then answers 409 or rethrows.
- **P3-1:** the bits are enum positions, so "BookCondition" and "City" are append-only (header notes in the migration and in `book-stock-summary.ts`). A test pins both enums' order and the bits a copy gets.
- **P3-2:** the quiet-write checks (a hold leaving stock available, a threshold, a description) compare the summary rows' `xmin`/`ctid`, so a refresh that rewrote equal values fails them.
- **P3-3:** "no lost update" is now a two-session interleaving: the second restock must wait for the first, then count both shops.
- **P3-4:** the desk refuses or sends back only a PENDING shop, and no route takes an APPROVED shop elsewhere (account deletion keeps it, 03-04). The test is renamed to what it covers, and the APPROVED→other transition stays covered by direct writes and the P2-1 interleaving.
- **P3-5:** the equivalence corpus adds a shop that moved city (KRIBI → LIMBE) after its copies were in, and a cover tie (one book in three shops, equal price, equal `createdAt`), with filters on LIMBE, KRIBI + ROMANS and GOOD + ROMANS.
- **P3-6:** every DROP of the rollback is `IF EXISTS`. The rollback was run on the worktree's two databases before re-applying the edited migration.

## Result

- Migration `apps/api/prisma/migrations/20261207130000_book_stock_summary/migration.sql`: tables `BookStockSummary` (per book) and `BookOfferSummary` (per book, shop, condition; index on `storeId`), FKs cascade on `Book` and `Store`; `public.binah_refresh_book_stock(uuid[])` (advisory lock class 506 in key order, then offer rows, then book rows; schema-qualified, `SET search_path = pg_catalog, public`); `binah_listing_stock_changed()` with statement-level `AFTER INSERT/UPDATE/DELETE` triggers on "Listing" (transition tables, only rows whose public-in-stock state or summary columns changed), `binah_store_stock_changed()` with `AFTER UPDATE` on "Store" (approval or city); backfill through the same function. Prisma models in `schema.prisma` (no drift: `prisma migrate diff` from the migrated database is empty). Rollback `apps/api/prisma/rollbacks/20261207130000_book_stock_summary.down.sql`.
- Search: `apps/api/src/catalog/book-stock-summary.ts` (fragments over the summary, header naming the trigger functions as the only writer); `search.service.ts` `summaryPath` (no words, no price, no shop), `bookCtes` grouping on given columns, `facetCtes` bit masks, `useStockSummary` switch (test only). `in-stock-copies.ts`: `IN_STOCK` names its SQL twin. No DTO, cursor or facet change: `pnpm run generate:api` left `openapi.json` and the client byte-identical (`api:check`: up to date).
- Inventory: `stock-holds.service.ts` `reserve` in one statement + `onceMoreIfCrossed` (Decisions).
- Tests: `apps/api/test/book-stock-summary.e2e-spec.ts` (criteria 2, 4, 7), `apps/api/test/migrations/book-stock-summary.e2e-spec.ts` (6), `apps/api/test/search.e2e-spec.ts` (« no-word searches answer the same from the summary », 9 filter sets × 4 sorts × pages and cursors: 5; one `BUDGET_MS = 100` and the `usedInCity` case: 1, 3), `apps/api/src/catalog/summary-writes.spec.ts` (no TypeScript writes the summary), `apps/api/test/fixtures/stock-summary.ts` (the recomputation, written from the in-stock rule).
- Red → green: writer and migration tests red (no tables); opposite carts red with 40P01 at round 0 (lines one per statement), then at round 10 (overdue expiry first); green after the remedies.
- EXPLAIN (ANALYZE, BUFFERS) on the p95 fixture (20 000 books, 50 shops, `work_mem` 32 MB), execution time, before (develop, load 2.5, other heavy slot busy) → after (load 1.0): `rayonAlone` 76.4 → 53.9 ms, `rayonNewest` 75.8 → 55.9, `cityPriceDesc` 73.0 → 65.5, `usedInCity` 76.6 → 65.1 (planning 1.1–1.9 ms both). Same-fixture p95 of 20 runs before: 114 / 116 / 108 / 104 ms.
- A/B in one process (60 interleaved runs, per-copy path vs summary, median / p95 ms, same answers compared each run: true for all): `rayonAlone` 69.3/82.2 → 54.3/60.2, `rayonNewest` 68.8/77.7 → 54.6/66.7, `cityPriceDesc` 71.1/79.3 → 64.9/72.2, `usedInCity` 73.0/79.9 → 64.9/73.2.
- p95 test, `CI=true`, `search.e2e-spec.ts` 44/44 twice in a row (first run both heavy slots free, load 2.5; second with the other slot busy, load 2.9): no words `rayonAlone` 64 / 69, `rayonNewest` 67 / 66, `cityPriceDesc` 76 / 76, `usedInCity` 81 / 85; with words 15–40, suggest 14–32, seller editions 14–55 (budget 100). On a fresh database (CI's first file, no statistics: `binah_e0506_fresh2_test`), `CI=true`: 44/44, no `SEARCH_TOO_SLOW`.
- Criterion 1 is left unticked: the p95 test runs only with `CI=true`, so `ai-flow verify` skips it; the PR's CI run is the proof (plan, Measurement 3). The local runs above are a hint.
- Verify (`timeout 2400 heavy ai-flow verify --story …`, HEAD 6d9faa3): passed, 4 commands (typecheck, test 338 s, lint, lint:deps); `Coverage: evidence`; scan: no finding. `harness check` and `harness evidence` run after it.
- No `cdt` check: no screen changes.

Review fixes, verified (07/12/2026): targeted runs green (`book-stock-summary.e2e-spec.ts`, the migration test, the search equivalence: 12/12). The first `ai-flow verify` after the fixes failed in `@binah/api#test` under machine load (`2026-12-07T16-49-29-731Z-verify.json`, whose captured tail kept only the web output, so the failing test is not named). The API suite run alone right after was all green (414 + 477 passed, 1 skipped), and a second verify passed (`2026-12-07T17-02-45-619Z-verify.json`: typecheck, test, lint, lint:deps ok). Both records are committed.

### Rollback Notes

- Revert the story's commits (the search goes back to grouping every copy, the p95 test to two budgets, `reserve` to one statement per line), then, on a database that ran the migration: `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f apps/api/prisma/rollbacks/20261207130000_book_stock_summary.down.sql` (drops the four triggers, the five functions and both tables, deletes the migration's `_prisma_migrations` row). Lossless: the summary is derived from "Listing" and "Store", which are untouched. Order matters: the code revert first, so no search reads the tables once they are gone.
- Re-applying later: `prisma migrate deploy` runs the migration again and backfills it from the copies as they are (tested in `test/migrations/book-stock-summary.e2e-spec.ts`).
- Files: `apps/api/prisma/schema.prisma` (two models, back-relations on `Book` and `Store`), the migration and rollback above, `apps/api/src/catalog/{book-stock-summary.ts,search.service.ts,in-stock-copies.ts,summary-writes.spec.ts}`, `apps/api/src/inventory/stock-holds.service.ts`, `apps/api/src/common/errors/crossed-transaction.ts`, `apps/api/src/shops/shop-review.service.ts`, `apps/api/src/listings/my-listings.service.ts`, the tests listed in Result.
