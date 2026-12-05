# Plan — Story 05-01

## Implementation Context

Likely files:
- API: `apps/api/src/inventory/{inventory.module,stock-movements.controller,stock-movements.service,stock-movements.dto,stock-rules}.ts`, `apps/api/src/inventory/public/index.ts` (`openingBalance`); `apps/api/src/app.module.ts`;
- `apps/api/src/listings/seller-listings.service.ts` (`writeCopy`: quantity 0, then `openingBalance`), `listings/listing-rules.ts` + `packages/shared/src/listings.ts` (`QUANTITY_MAX` 999), `listings/seller-listings.dto.ts` (description of the quantity);
- `apps/api/prisma/schema.prisma`, a new migration `<timestamp>_stock_movements` plus its `prisma/rollbacks/<timestamp>_stock_movements.down.sql`; `apps/api/prisma/seed.ts` (opening movements for seed listings);
- `packages/shared/src/stock.ts` (reasons, their sign and labels' keys, note limit), held equal to `inventory/stock-rules.ts` by `stock-rules.spec.ts`;
- `.dependency-cruiser.*` (rules `inventory-boundaries`, `inventory-public-only`), `apps/api/src/inventory/inventory-writes.spec.ts`, `apps/api/src/roles-coverage.spec.ts`;
- web: 04-06's row component under `apps/web/components/seller/` (stepper), new `apps/web/components/seller/stock-correction*.tsx` (panel / drawer), `apps/web/lib/seller-stock.ts`, `apps/web/app/(seller)/seller/stock/page.tsx` (redirect), `apps/web/messages/fr.json` (`stock`);
- tests: `apps/api/test/stock-movements.e2e-spec.ts`, `apps/api/test/seller-listings.e2e-spec.ts` (999 and the opening movement), `apps/api/test/migrations/` (backfill), `apps/web/__tests__/stock-correction.test.tsx`.

Search anchors: `QUANTITY_MAX`, `writeCopy`, `ownApprovedShop`, `Listing_quantity_max`, `PlaceholderPage page="sellerStock"`, `routes.sellerStock`.

Execution mode: `STRICT` (a new module and boundary, a migration and backfill on `Listing`, concurrent writes to stock). Scout pre-step: `no` (the readers of `quantity` are 05-02's).

Avoid: `catalog/in-stock-copies.ts` (05-02), 04-06's status, edit and withdraw logic, any write of `Listing.quantity` outside `inventory`.

Validation focus: ownership (404 on another shop's id), the conditional update (no double move, never below 0 or above 999), reason/sign mapping, the backfill, the boundary.

## Technical Notes

- One rule set for reasons: `STOCK_REASONS = { RESTOCK_RECEIVED: { sign: +1, type: 'RESTOCK' }, COUNT_ERROR: { sign: 0 (either), type: 'MANUAL_ADJUSTMENT' }, SOLD_IN_SHOP: { sign: -1, … }, DAMAGED: { -1, 'DAMAGE' }, LOST: { -1, 'LOSS' } }` in `packages/shared`; the API copy is held equal by a spec, as with `LISTING_RULES`.
- The service runs in `prisma.$transaction`: `ownApprovedShop(tx, user.id)`, then the conditional `UPDATE … RETURNING quantity` through `$queryRaw` (Prisma's `updateMany` cannot express `quantity + delta` bounds with the expected value as cleanly; either is fine if one statement). No row → find out why: the listing is not the shop's → 404 `LISTING_NOT_FOUND`; otherwise 409 `STOCK_CHANGED`. Then insert the movement with `quantityAfter`.
- `openingBalance(tx, { listingId, storeId }, quantity, actorId)` sets the quantity and writes the movement. `writeCopy` keeps its signature. The listing is created at 0, so `Listing.quantity` is never written by `listings` (checked by `inventory-writes.spec.ts`: no `quantity:` in a `listing.create/update` data object outside `inventory`).
- `actorId` is a plain uuid column with a foreign key to `User` (`onDelete: Restrict`; users are anonymised, never deleted). No `AccountDeletionHooks` entry: a movement keeps its author, and 05-03 shows « compte supprimé » from `deletedAt`.
- Logging: no new structured key (the movement is in the table).

## Decisions

- Décidé par l'humain le 05/12: one page (`/seller/books`), `/seller/stock` redirects; `inventory` is the only writer of `Listing.quantity`; owner only; stepper stages and the panel asks a required reason; reasons by sign as listed, `RESTOCK` new; note ≤ 200; drafts and withdrawn editable; ceiling 999.
- `expectedQuantity` instead of an idempotency key: it guards both the double tap and a stale screen with one condition, and needs no key table.
- Another shop's listing answers 404 (as 04-06): its existence is not the caller's business.
- A deleted never-published draft cascades its movements; published or withdrawn listings cannot be deleted (04-06), so their history is kept forever.
- The backfill writes no movement for a listing at 0: there was nothing to open.

## Test Plan

- TDD e2e for criteria 1–7 on a real Postgres (the concurrent pair with two connections, `Promise.all`).
- Migration test: seeded listings before, opening movements after; the rollback file reverses it.
- Vitest for the panel (sign filters the reasons, staged target, no save without reason).
- `cdt` at 390 px and 1440 px with a seller of an approved seed shop; then the copy searched as a reader.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | − with reason, reader follows | `apps/api/test/stock-movements.e2e-spec.ts::a sale in the shop takes the copy out of the search` |
| 2 | reason and sign | `apps/api/test/stock-movements.e2e-spec.ts::a reason of the wrong sign is refused` |
| 3 | bounds and note | `apps/api/test/stock-movements.e2e-spec.ts::below 0, above 999 and a long note are refused` |
| 4 | double tap | `apps/api/test/stock-movements.e2e-spec.ts::two identical corrections move the stock once` |
| 5 | access | `apps/api/test/stock-movements.e2e-spec.ts::another shop is 404, other roles 403, signed out 401`; `apps/api/src/roles-coverage.spec.ts` |
| 6 | draft and withdrawn | `apps/api/test/stock-movements.e2e-spec.ts::a draft and a withdrawn copy are corrected and keep their status` |
| 7 | backfill and creation | `apps/api/test/migrations/stock-movements.e2e-spec.ts::every listing in stock has its opening balance`; `apps/api/test/seller-listings.e2e-spec.ts::a copy of 120 opens its stock` |
| 8 | panel | `apps/web/__tests__/stock-correction.test.tsx::the minus shows only the minus reasons`; `cdt` |
| 9 | redirect | `apps/web/__tests__/stock-correction.test.tsx::seller stock redirects to my books`; `cdt` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge and run `prisma/rollbacks/<timestamp>_stock_movements.down.sql`: the quantities stay as they are, the movements and the 999 ceiling go (a listing above 99 must be lowered first, the down file says so).
