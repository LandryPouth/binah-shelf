# Plan — Story 05-06

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` (two models, read-only for the app: `BookStockSummary`, `BookOfferSummary`), migration `apps/api/prisma/migrations/<timestamp>_book_stock_summary/migration.sql` (tables, functions, triggers, backfill) and `apps/api/prisma/rollbacks/<timestamp>_book_stock_summary.down.sql`. Timestamp: after every landed migration when the story starts (last landed today: `20261207120000_low_stock_threshold`).
- The search: `apps/api/src/catalog/search.service.ts` (`search`: choose the path; a new `summaryCtes` beside `bookCtes` / `facetCtes` / `pageCtes`), possibly a new `apps/api/src/catalog/book-stock-summary.ts` (the SQL fragments over the summary, with a header that names the trigger functions as their writer); `apps/api/src/catalog/in-stock-copies.ts` (a note on `IN_STOCK`: the migration's `binah_refresh_*` functions restate it, held equal by the equivalence test).
- Inventory, only if the deadlock test asks for it: `apps/api/src/inventory/stock-holds.service.ts` (`reserve` applies its lines in one statement), else a retry on 40P01 through `apps/api/src/common/errors/crossed-transaction.ts`.
- Tests: `apps/api/test/search.e2e-spec.ts` (p95: one budget, a new no-word case; equivalence of the two paths), new `apps/api/test/book-stock-summary.e2e-spec.ts` (every writer, in-transaction reads, rollback, concurrency), new `apps/api/test/migrations/book-stock-summary.e2e-spec.ts` (backfill, rollback, re-apply), new `apps/api/src/catalog/summary-writes.spec.ts` (no TypeScript source writes the summary tables).

Search anchors: `NO_WORDS_BUDGET_MS`, `WITH_WORDS_BUDGET_MS`, `bookCtes`, `facetCtes`, `pageCtes`, `cover_details AS MATERIALIZED`, `flagged`, `cityShops`, `allBut`, `IN_STOCK`, `inApprovedShop`, `binah_book_search_text` (trigger precedent and `search_path` rule, migration `20261202130000_book_editions`), `lockCopies`, `HOLD_LOCK_CLASS`, `isCrossedTransaction`, `scratchUrl` (migration test pattern, `test/migrations/stock-holds.e2e-spec.ts`).

Execution mode: `STRICT` — a migration with triggers on `Listing` and `Store`, the tables every reader path and every stock write touch; concurrency on the stock path; a read-model whose drift would show wrong cards. Scout pre-step: `no` (the writers are listed below; re-check with `rg -n 'listing\.(create|update|delete)|UPDATE "Listing"|store\.(create|update)' apps/api/src --glob '!**/generated/**'` at the start).

Avoid: changing any DTO, cursor format or facet semantics; touching `suggest`, `copies`, the home or the book page; any TypeScript write to the summary tables; `catalog` importing `inventory` (or the reverse); `heavy`-free runs of the suite or the p95.

Validation focus: equivalence of the two paths (the summary is only a cache of the grouping); summary = recomputation after every writer, inside the transaction; no lost update between two transactions on one book; no deadlock on multi-book holds; p95 under 100 ms on CI with the fixture; backfill and rollback.

## Technical Notes

### Shape (two tables, the database writes both)

- `BookOfferSummary` — one row per (book, shop, condition) with at least one public copy in stock (`status = PUBLISHED`, `quantity − reservedQuantity > 0`, shop `APPROVED`): `bookId`, `storeId`, `condition`, `city` (the shop's), `minPriceXaf`, `maxPriceXaf`, `newestAt` (max `createdAt`), `coverListingId`, `coverCreatedAt` (that group's cheapest copy, then oldest, then id). PK `(bookId, storeId, condition)`; index on `storeId` (the shop refresh) and whatever `EXPLAIN` asks for the city/condition paths. FK `bookId` and `storeId` `ON DELETE CASCADE`; no FK on `coverListingId` (derived, refreshed in the same statement; a cascade would race the refresh trigger).
- `BookStockSummary` — one row per book that has an offer row: `bookId` (PK, FK cascade), `shopsCount`, `minPriceXaf`, `maxPriceXaf`, `newestAt`, `conditionBits`, `cityBits` (bit = the value's position in `enum_range(NULL::"BookCondition")` / `enum_range(NULL::"City")`, minus 1: enum order, stable because Postgres appends new values; the query maps `CITIES`' reader order onto it), `coverListingId`, `coverPriceXaf`, `coverCreatedAt`.
- Both in `schema.prisma` (so `prisma migrate` sees no drift); the functions and triggers live in the migration SQL only, as the `searchText` trigger does.

### How the database keeps it (one place, same transaction)

- `public.binah_refresh_book_stock(book_ids uuid[], offer_keys …)`: (1) `pg_advisory_xact_lock(506, hashtext(bookId::text))` for each book, **ordered by the hash key** (a total order on the keys actually locked, so two multi-book statements never lock in opposite orders, collisions included); (2) only then, in new statements (READ COMMITTED: each statement of a volatile function sees what committed while it waited), delete and re-insert the affected `BookOfferSummary` keys from `Listing` ⋈ `Store`; (3) delete and re-insert the `BookStockSummary` rows of those books from their offer rows. Schema-qualified names, `SET search_path = pg_catalog, public` on the function.
- Statement-level `AFTER INSERT`, `AFTER UPDATE`, `AFTER DELETE` triggers on `Listing` with transition tables (`REFERENCING NEW TABLE / OLD TABLE`; one trigger per event if Postgres refuses transition tables on a multi-event trigger), set-based: the affected keys are the old and new `(bookId, storeId, condition)` of the rows where the row-level « public in stock » flag (`status = PUBLISHED AND quantity − reservedQuantity > 0`) changed, or where either side was in stock and `priceXaf`, `condition`, `createdAt`, `bookId` or `storeId` changed. Nothing else calls the refresh: a threshold, a description, a photo, a hold that leaves stock available take no lock and do no work. The photo is read live from `Listing` by `coverListingId` at page time, so a photo change needs no refresh.
- Statement-level `AFTER UPDATE` trigger on `Store`, for rows whose `status` or `city` changed: every offer key of those shops (from `Listing` by `storeId`), then their books.
- Set-based matters for the fixture too: the p95 test's `createMany` of 20 000 copies refreshes in one pass, not 20 000 calls.
- The in-stock rule is now written in two languages: `IN_STOCK` + `approvedShop()` in TypeScript, and the functions' SQL. A comment at both places names the other, and the equivalence test (criterion 5) plus the writer test (criteria 2 and 4) fail if they drift. A future change of the public-copy rule changes the function in a new migration.

### How the search reads it

- `search()` takes the summary path when `query === null` and `priceMin`, `priceMax`, `store` are null. Words, ISBN, price or shop → today's `bookCtes` path, unchanged.
- No city or condition filter: `BookStockSummary` ⋈ `Book` (rayon, language as flags) gives the book rows directly — no grouping. With a city and/or condition filter: `BookOfferSummary` filtered on them, grouped per book (narrow, one table, no `Listing`/`Store` join, no `NOT IN` subplan); `shopsCount` = distinct shops of the kept rows; the cover is the cheapest kept row's cover.
- Facets, each family counted with every other family's filter (04-10's rule): rayons and languages from the book rows; conditions from `conditionBits` (or the kept offer rows' `bit_or`); cities from `BookStockSummary.cityBits` with only rayon/language/condition applied (condition set → from the offer rows); price range from `min(minPriceXaf)`, `max(maxPriceXaf)`; shops (`topShops`) and `shops` from `BookOfferSummary` per `storeId` (count of distinct books passing every filter but the shop's); `storesTotal` = shops with any offer row. Reuse `topShops`, `pageOrder`, `afterCursor`, `pageItems` and `copyDetails(cover)` as they are: the page reads the 25 covers by id, `MATERIALIZED`.
- Same SQL statement shape as the grouping path (one round trip, inside `inTimeLimit`'s transaction batch, `statement_timeout`): the time limit and `SEARCH_TOO_SLOW` behave the same.

### Measurement (how the p95 is proven)

1. Before any code: on the CI fixture (the p95 test's catalogue, `CI=true`), capture `EXPLAIN (ANALYZE, BUFFERS)` of `rayonAlone`, `rayonNewest`, `cityPriceDesc` on `develop`, and the p95 numbers from the test's annotation. Record them in tasks.md Result.
2. After: the same `EXPLAIN`s and the annotation, two consecutive green runs of `search.e2e-spec.ts` with `CI=true`, both `heavy` slots free (`heavy --status`), load noted; plus an A/B in one process (old and new path on the same 20 000 books, 60 interleaved runs, median / p95), as 04-10 did, with « same answers » compared.
3. The CI run of the PR is the proof that counts (criterion 1). A local run at load is a hint, not a verdict (04-10: load 15–20 doubled every number).
4. If the city or condition cases stay above 100 ms because of the per-book grouping of `BookOfferSummary`, the fallback is a per (book, city) row in `BookStockSummary`'s place for the city case (decide on the measured plan, write it in Decisions); do not loosen the budget.

## Decisions

- **Who keeps the summary current: Postgres triggers on `Listing` and `Store`** (recommended, chosen for the plan). One place, the same transaction for every writer by construction — inventory's corrections, holds, expiry, sweep and sales; listings' create, publish, withdraw, delete and edits; shops' review and city changes; the seed and the e2e fixtures' raw `createMany` too. No module boundary is crossed: `inventory`, `listings` and `shops` keep writing only what they write today, and `catalog` only reads (the approved boundary « writes to the stock columns only from `inventory` » is untouched; no new module, so `## Boundaries` is unchanged). Precedent: `Book.searchText` is kept by a trigger on `BookEdition` (migration `20261202130000_book_editions`). Cost: the in-stock rule restated in SQL (guarded by tests), and logic hidden from TypeScript readers (named in `in-stock-copies.ts` and the new fragment file's header).
- Rejected — **application calls from each module**: about ten write paths in three modules (and every future one, epic 07's checkout included) must each remember to call a `catalog` refresh; `shops` and `inventory` would depend on `catalog`, against the epic's boundaries and the current dependency direction (`catalog` → `shops/public`); a missed path drifts silently, and the fixtures' raw writes would not refresh at all.
- Rejected — **query-time only** (a covering or partial index on `Listing`, `work_mem`): story 04-10 already tried the query-side levers (flags per copy, bit flags, one facet pass, 32 MB `work_mem`, page-only shop counts) and stayed at 105–125 ms at load; an index does not remove the per-book aggregation over every copy, which is the cost. **Materialized view**: `REFRESH` runs outside the write's transaction (concurrently or not), so criterion 2 (« right in the same transaction ») fails by design.
- Two tables, not one: `BookStockSummary` alone cannot answer a city or condition filter (the « dès » price and the shop count change with them) nor the shop facet; `BookOfferSummary` alone puts the per-book grouping back on the rayon case, the broadest one. Per (book, shop, condition) keeps the condition filter (« Occasion » browsing) on the fast path; a price range cannot be summarised and stays on the per-copy path.
- **Scope of « no-word searches back under 100 ms »** (reading of the owner's criterion, not a behaviour change): the summary serves no-word searches filtered by rayon, language, city and condition; a no-word search with a price range or a shop keeps the per-copy path (today's speed). The p95 test measures its three no-word cases plus a new « occasion in a city » one (`conditions: USED values, city: DOUALA, price-asc`), all under 100 ms. Answers do not change on any path.
- **Serialise per book, lock keys in key order**: without the per-book advisory lock, two transactions changing copies of one book in two shops each recompute from a snapshot missing the other (lost update). Lock class `506` (`HOLD_LOCK_CLASS` 502 and `SHELF_LOCK_CLASS` 606 are taken). Statement-level triggers lock a statement's books in hash-key order. Across statements of one transaction (05-02's `reserve` updates one line per statement), two carts over different copies of the same two books could still lock in opposite orders, but only when both take last copies (the trigger does nothing otherwise). The implementer writes that e2e first; if it deadlocks, `reserve` applies its lines in one `UPDATE … FROM unnest(…)` (one statement, so one sorted lock pass), else a retry once on 40P01 with `isCrossedTransaction`. The sweep (one set statement) is covered by the statement-level ordering.
- **Backfill in the migration** (one `INSERT … SELECT … GROUP BY` per table, after the triggers are created, in the migration's transaction): the summary is right from the first deploy. The rollback drops triggers, functions and tables. It is lossless (the summary is derived) and deletes its `_prisma_migrations` row, as the earlier rollback files do.

## Test Plan

- TDD: first the equivalence test (red: no summary path) and the writer test (red: no tables), then the migration, then the search path.
- Equivalence (`search.e2e-spec.ts`): a seeded catalogue with several copies per book across shops, cities, conditions, prices that tie, publication dates that tie, a shop not approved, a withdrawn copy, a fully held copy; for each combination of {no filter, rayon, language, city, condition, city + condition, rayon + city} × 4 sorts, page 1, page 2 and the cursor walk: summary path deep-equals the per-copy path (call the private path through a test-only switch on `SearchService`, e.g. `useStockSummary = false`, as `statementTimeoutMs` is overridable).
- Writers (`book-stock-summary.e2e-spec.ts`): for each writer of the Requirements, call the real service, then compare the two summary tables with a recomputation query (written in the test from `inStockCopies`' rule); for criterion 2, read the summary inside the write's transaction (a `$transaction` that runs the inventory call's SQL path, or a trigger-level check through `pg` on one connection: `BEGIN; <write>; SELECT summary; ROLLBACK;` then check it is unchanged).
- Concurrency: the 20-way race of 05-02 extended with the summary check; two carts in opposite book order over different copies, 10 rounds in parallel on separate connections; two shops of one book corrected in parallel, 20 rounds (the lost-update case).
- Migration (`test/migrations/book-stock-summary.e2e-spec.ts`): scratch database, replay up to the migration, seed copies in every state (draft, withdrawn, 0 available, fully held, pending shop, two shops, two conditions), apply, compare with the recomputation; run the rollback, check the objects are gone and the app tables untouched; apply again.
- Guard (`summary-writes.spec.ts`): no `.ts` file under `apps/api/src` writes `BookStockSummary` or `BookOfferSummary` (client calls or SQL), as `inventory-writes.spec.ts` does for the stock columns.
- p95: the existing CI test, one budget; see Technical Notes → Measurement.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | no-word p95 under 100 ms on 20 000 books | `apps/api/test/search.e2e-spec.ts::p95 on 20 000 books: every search under 100 ms` (CI) + tasks.md Result (EXPLAIN before/after, A/B) |
| 2 | correction, hold, release, expiry, sale: summary right in the same transaction | `apps/api/test/book-stock-summary.e2e-spec.ts::stock writes keep the summary in their transaction` |
| 3 | 150 ms budget removed | `apps/api/test/search.e2e-spec.ts` (one `BUDGET_MS = 100`, `NO_WORDS_BUDGET_MS` gone) |
| 4 | listing and shop writers | `apps/api/test/book-stock-summary.e2e-spec.ts::listing and shop writes keep the summary` |
| 5 | same answers on both paths | `apps/api/test/search.e2e-spec.ts::no-word searches answer the same from the summary` |
| 6 | backfill, rollback, re-apply | `apps/api/test/migrations/book-stock-summary.e2e-spec.ts` |
| 7 | races and opposite-order carts | `apps/api/test/book-stock-summary.e2e-spec.ts::last copy race, opposite carts, two shops of one book` |
| — | nothing in TypeScript writes the summary | `apps/api/src/catalog/summary-writes.spec.ts` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge (the search goes back to the grouping, the test to two budgets), then `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f apps/api/prisma/rollbacks/<timestamp>_book_stock_summary.down.sql`: triggers, functions and both tables dropped, its `_prisma_migrations` row deleted. No data is lost: the summary is derived from `Listing` and `Store`.
