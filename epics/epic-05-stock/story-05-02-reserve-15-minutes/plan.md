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

## Rollback

Revert the merge and run `prisma/rollbacks/<timestamp>_stock_holds.down.sql`: holds and the counter go, and the seam reads `quantity > 0` again. Release every active hold first; there are none outside dev until epic 07.
