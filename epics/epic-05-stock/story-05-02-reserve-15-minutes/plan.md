# Plan — Story 05-02

## Implementation Context

Likely files:
- API: `apps/api/src/inventory/{stock-holds.service,stock-hold-sweep.service,stock-holds.config}.ts`, `inventory/public/index.ts` (`reserve`, `release`, `convertToSale`, their result types), `inventory/stock-movements.service.ts` (the `STOCK_RESERVED` guard), `apps/api/src/inventory/scripts/stock-hold.ts` + `apps/api/package.json` (`stock:hold`);
- the seam: `apps/api/src/catalog/in-stock-copies.ts` (`IN_STOCK`, `stockPerShop`, the copy columns), `catalog/book-page.ts`, `catalog/books.service.ts` (available instead of `quantity`); `apps/api/src/listings/seller-listings.service.ts` + DTO (04-06's list gains `reservedQuantity`);
- `apps/api/prisma/schema.prisma`, migration `<timestamp>_stock_holds` and its rollback file; `apps/api/.env.example` (`STOCK_HOLD_MINUTES=15`);
- web: 04-06's row component (« Réservé » column), `fr.json` (`stockHolds`);
- tests: `apps/api/test/stock-holds.e2e-spec.ts`, `apps/api/test/{search,books,home,stores,shelf}.e2e-spec.ts` (held copy is « Épuisé »), `apps/api/src/inventory/stock-holds.spec.ts` (expiry arithmetic).

Search anchors (`lastCopy` is gone once 04-09 has landed: then `offers`, `shopsCount`, `minPriceXaf`): `IN_STOCK`, `l."quantity"`, `stockPerShop`, `lastCopy`, `copy.quantity`, `PHOTO_CLEANUP_JOB` (the `@Cron` pattern), `seed-guard`.

Execution mode: `STRICT` (concurrency on stock, the seam every reader path uses, a public API other epics will build on). Scout pre-step: `yes`: every reader of `quantity` (`rg -n "quantity" apps/api/src apps/web --glob '!**/generated/**'`), to switch each to available stock or leave it on hand on purpose.

Avoid: any HTTP route for holds; `catalog` importing `inventory` (it reads `Listing.reservedQuantity` as a column, in the seam only).

Validation focus: the 20-way race, all-or-nothing, idempotent convert and reserve, expiry without the job, deadlock-free ordering, search p95.

## Technical Notes

- `reserve`: `SELECT … FROM "Listing" WHERE id = ANY($1) ORDER BY id FOR UPDATE`. Expire the overdue holds of those listings. Check each line, then `UPDATE "Listing" SET "reservedQuantity" = "reservedQuantity" + n WHERE id = … AND quantity - "reservedQuantity" >= n` (the condition stays as a second guard). Insert reservations and movements. Any line short → throw inside the transaction and answer `unavailable` after the rollback.
- Idempotency: a unique index `(holderRef, idempotencyKey)`. On P2002, read and return the existing set (`retriedOnce` pattern).
- Counter consistency: `reservedQuantity` always equals the sum of `ACTIVE` reservations. This is checked by an e2e assertion after each scenario, and by a dev query documented in the module header. A hold past `expiresAt` but not yet swept still counts until the next touch or the sweep; this is the accepted lag of up to 1 min (decision below).
- The seam: `IN_STOCK = PUBLISHED AND l."quantity" - l."reservedQuantity" > 0`. The copy columns return `available` under the name the callers read today (`quantity`), so the readers' DTOs do not change shape. Re-run `EXPLAIN` on the broad search.
- The sweep: `UPDATE "StockReservation" SET status = 'EXPIRED' … WHERE status = 'ACTIVE' AND "expiresAt" <= now() RETURNING …`, in batches of 500, then lower each listing's counter and write the movements in the same transaction.
- 05-01's correction: add `AND quantity + delta >= "reservedQuantity"` to the conditional update. Tell `STOCK_RESERVED` apart from `STOCK_CHANGED` by reading the row after a miss.

## Decisions

- Décidé par l'humain le 05/12: internal API only, plus e2e proofs and a dev script; « Réservé » for the seller; fully held = « Épuisé » for readers; 409 `STOCK_RESERVED` below the held count; holds are history lines that do not change on hand.
- A counter on `Listing` rather than summing holds on read: the seam stays one column comparison (search budget), and §14.3 allows a counter « avec une stratégie de cohérence documentée ». The strategy is the one above: touch-time expiry plus a one-minute sweep.
- `convertToSale` after expiry changes nothing and says so. It does not re-reserve: epic 08 owns the late-payment exception (brief §6.3).
- `holderRef` is opaque and carries no user id, so no account-deletion hook is needed.
- The seller follows the board (review round 1, P2-1; `Vendeur-stock`: Petit Pays, stock 1, « 1 · paiement en cours », « Stock bas », not « Épuisé »): the seller's shown state in « Mes livres » (`shownStatus`, the future « Épuisés » chip of 05-04) reads stock ON HAND; readers (search, book page, shop counts, home, shelf) read AVAILABLE stock (`IN_STOCK`, `hasStock`). This replaces the first reading « fully held = « Épuisé » for the seller too ».
- Décidé par l'humain le 07/12/2026 (review round 1, P2-4): at 390 px, where the board's mobile view has no hold text and the « Réservé » column is hidden (under 1100 px), the row note says « 1 réservé, paiement en cours », as implemented.
- A repeat of `reserve` with a key whose holds are no longer all ACTIVE answers `{ ok: false, reason: 'ENDED', reservations }` (P2-2), never `ok: true`; overdue holds of the set are expired first.

## Test Plan

- TDD e2e for criteria 1–7 and 10 on a real Postgres. The race uses 20 separate Prisma clients or `pg` connections; after each scenario, the counter equals the sum of active holds.
- Vitest: expiry and the reason mapping; web row « Réservé ».
- The 06-02 search budget test (`CI=true`).
- `cdt` at 390 px and 1440 px after `stock:hold`: the seller's « Réservé », the reader's « Épuisé », then back after release.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | last copy race | `apps/api/test/stock-holds.e2e-spec.ts::twenty buyers, one hold on the last copy` |
| 2 | all or nothing | `apps/api/test/stock-holds.e2e-spec.ts::a cart short on one line holds nothing` |
| 3 | expiry | `apps/api/test/stock-holds.e2e-spec.ts::an overdue hold is released by the next hold and by the sweep` |
| 4 | convert once | `apps/api/test/stock-holds.e2e-spec.ts::a sale is counted once, an expired hold is not sold` |
| 5 | idempotent reserve | `apps/api/test/stock-holds.e2e-spec.ts::the same key holds once` |
| 6 | readers | `apps/api/test/books.e2e-spec.ts::a fully held copy reads sold out`; `apps/api/test/search.e2e-spec.ts::a held last copy leaves the search` |
| 7 | correction guard | `apps/api/test/stock-movements.e2e-spec.ts::a correction below the held count is refused` |
| 8 | « Réservé » | `apps/web/__tests__/my-books.test.tsx::the reserved column`; `cdt` |
| 9 | search budget | `apps/api/test/search.e2e-spec.ts` (06-02's p95 test) |
| 10 | script guard | `apps/api/src/inventory/scripts/stock-hold.spec.ts::refused in production` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Residual risks

- Clock skew between API instances: every write takes `now` from its own instance's clock (`expiresAt`, expiry, line dates). Two instances whose clocks differ by a few seconds may expire a hold a few seconds early or late, and their lines may interleave out of true order by that much. Acceptable at 15-minute holds; keep instances on NTP. The database clock is not used for these.
- Pool contention for epic 07: a burst of `reserve` calls on one hot copy queues on its row lock; with a small Prisma pool, calls waiting for a connection or past the transaction timeout surface as thrown errors, not as `unavailable`. Epic 07's checkout must map those errors to a retryable « try again » and size the pool / transaction timeout for its expected burst.

## Review findings

### Round 1 (independent subagent review: P0 0, P1 0, P2 4, P3 10) — all fixed

- P2-1 seller state for a fully held copy: `shownStatus` reads on hand (`listings/listing-status.ts`), readers keep `IN_STOCK` / `hasStock` on available. Tests: `listing-status.spec.ts::the seller reads stock on hand…`, `::readers read available stock…`, `stock-holds.e2e-spec.ts::a fully held copy reads sold out…` (`state: 'ONLINE'`), web fixture in `my-books.test.tsx`.
- P2-2 replay of an ended key: the repeat locks its set's copies, expires overdue holds, answers `ok: true` only when all are ACTIVE, else `reason: 'ENDED'`; documented in `inventory/public`. Test: `stock-holds.e2e-spec.ts::a repeat of a key whose holds are over answers ENDED, never ok` (replay at `at(16)`, released, sold).
- P2-3 correction lazy expiry: `stock-holds.e2e-spec.ts::a seller's correction expires the copy's overdue hold first…` (a hold made 20 minutes ago, over 5 minutes ago, never swept; the seller's `POST …/stock-movements` −1 answers 201: hold EXPIRED, one RESERVATION_RELEASE dated at its expiry before the correction line, by `createdAt`; through HTTP, as `lint:deps` keeps tests off `inventory`'s internals). The correction line is now dated by the `now` it is given.
- P2-4 390 px row note: kept; owner decision recorded above.
- P3-1 release past expiry: `expireOverdueHolds` after the lock in `release`. Test: `::a release past its time reports EXPIRED, with one release line`.
- P3-2 same-timestamp lines: expiry release lines dated at the hold's `expiresAt`; the e2e's sort-by-`heldDelta` removed, history read by `(createdAt, id)` and its dates asserted.
- P3-3 advisory lock: `pg_advisory_xact_lock(HOLD_LOCK_CLASS, hashtext(holderRef || ':' || key))`, class 502. Test: `stock-holds.spec.ts::has its own class…` (no two `*_LOCK_CLASS` share a number).
- P3-4 migration CHECKs `NOT VALID` then `VALIDATE CONSTRAINT`; P3-5 `reservationId` FK `ON DELETE NO ACTION`. Test: `test/migrations/stock-holds.e2e-spec.ts` (every CHECK validated; a hold with lines is not deleted alone; deleting the copy cascades to both).
- P3-6 set-based expiry (one statement for holds and counters), sweep batch 100. Test: `::the sweep ends many holds of many copies at once…`.
- P3-7 residual risks above.
- P3-8 `no-reference-moderation.e2e-spec.ts`: the later migrations' rollbacks run first, newest first, then the tested one.
- P3-9 OpenAPI descriptions of `OfferDto.quantity` and `offers` (available stock); client regenerated (`generate:api`).
- P3-10 `home.e2e-spec.ts::a copy fully held for a checkout is not the example…`, `shelf.e2e-spec.ts::a kept copy fully held for a checkout reads not in stock…`.

After the round, 05-03 merged from develop: `heldDelta` on the history lines and the hold lines' words (see `tasks.md` Decisions).

Red → green: each fix broken in turn, its test(s) red, restored, green (P2-1, P2-2, P2-3, P3-1, P3-2, P3-3, P3-4, P3-5, P3-10).

## Rollback

Revert the merge and run `prisma/rollbacks/<timestamp>_stock_holds.down.sql`: holds and the counter go, and the seam reads `quantity > 0` again. Release every active hold first; there are none outside dev until epic 07.
