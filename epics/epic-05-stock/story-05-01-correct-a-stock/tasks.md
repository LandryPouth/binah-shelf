# Tasks — Story 05-01

## Status

in-progress

## Pre-Implementation

- [x] Story 04-06 (and 04-05) merged on `develop`; otherwise stop
- [x] Read boards Vendeur-stock, Vendeur-stock-mobile; read 04-06's row component
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing e2e: criteria 1–7
- [x] Migration (`StockMovementType`, `StockReason`, `StockMovement`, backfill, ceiling 999) and its rollback file; seed opening movements
- [x] `inventory` module and `inventory/public` `openingBalance`; `writeCopy` through it; shared reason rules and their spec; dependency-cruiser rules and `inventory-writes.spec.ts`
- [x] Web: stepper on « Mes livres » rows, « Corriger un stock » panel / drawer, `/seller/stock` redirect; OpenAPI regenerated

## Validation

- [x] Commands of `plan.md` green, via `heavy`
- [x] `cdt` at 390 px and 1440 px; the corrected copy checked as a reader

## Decisions

- Reasons are a shadcn `ToggleGroup` (single choice, radios), not the board's `<select>`: owner rule of 06/12/2026 (shadcn only, no native element); a chip is also one tap at the counter. Copy of the board kept word for word; the board's preset note is not a value.
- The side panel shows from 901 px (`wide:`, the board's `lay2`); below, the one `Overlay` (Drawer ≤ 700 px, Dialog 701–900 px), which repeats − / + beside « 1 → 0 » because the row is under its backdrop. Before any tap the side panel says « Touchez − ou + sur un livre pour corriger son stock. » (new copy: the board shows a staged example).
- `StockCorrectionProvider` wraps `MyBooks` in `app/(seller)/seller/books/page.tsx`, not inside `MyBooks`, so « Mes livres »' table, chips and statuses (04-08's area) are untouched; without the provider the cell shows the plain quantity.
- Bounds and reason/sign refused in the DTO (400, nothing written) from `expectedQuantity + delta`; the conditional update still re-checks 0–999 and the expected quantity, so a stale value is a 409, never a write.
- `inventory/public` also exports `InventoryModule`; `app.module.ts` imports the module file directly, as for the other modules (allowed by `inventory-public-only`).
- `Listing.updatedAt` is set by the correction's raw update (Prisma's `@updatedAt` does not run on raw SQL).
- CHECKs scoped to the five types written here (`delta <> 0`, reason required for corrections): 05-02's hold lines are free to set their own.
- `/seller/stock` and anything under it redirect in `next.config.ts` (`PERMANENT_REDIRECTS`), before the proxy or any page: a true 308.
- Review round 1, P2-1: a copy with any movement other than `OPENING_BALANCE` is never deleted, whatever made it deletable (a draft, a refused reference): 409 `STOCK_HISTORY_KEPT` « Le stock de ce livre a déjà été corrigé : son historique est gardé, ce livre ne peut plus être supprimé. », and « Mes livres » answers `deletable: false` for it (the button is not offered; a stale page gets the message, then reads the page again). The guard is in the service (`inventory/public` `withStockHistory`), so the cascade stays for a copy with its opening balance only (a draft never corrected). Kept generic on purpose: 04-08 removes the refused-reference path.
- Review round 1, P3-3: the side panel now holds the same − / + as the overlay beside « 1 → 0 »: the first tap moves the focus to the panel's title, so a keyboard goes on there (otherwise it would tab back to the row for each tap).

## Human to-do

## Result

Implemented in STRICT mode on branch `story-05-01-correct-a-stock` (from develop de96fb9).

- API: new module `apps/api/src/inventory` (`InventoryModule`, `StockMovementsController`/`Service`, DTO, `stock-rules.ts`, `opening-balance.ts`, `public/index.ts`). `POST /v1/seller/listings/{id}/stock-movements` (`@Roles('SELLER')`): `ownApprovedShop` read `FOR SHARE`, then one conditional `UPDATE … RETURNING` (own shop, `quantity = expectedQuantity`, result 0–999), then the movement, in one transaction; no row → 404 `LISTING_NOT_FOUND` (not the shop's) or 409 `STOCK_CHANGED`. Reason/sign, bounds (`expectedQuantity + delta`), note (tidied, `charLength` ≤ 200, no control/format character) are 400 `VALIDATION_FAILED` in the DTO.
- Creation: `writeCopy` writes the copy at 0, then `inventory/public` `openingBalance` sets the quantity and writes `OPENING_BALANCE` in the same transaction. `QUANTITY_MAX` / `LISTING_RULES.quantityMax` 999.
- Migration `20261206120000_stock_movements`: enums `StockMovementType`, `StockReason`, table `StockMovement` (FK listing cascade, store and actor restrict, two indexes, CHECKs `StockMovement_delta_not_zero`, `_quantity_after`, `_note_length`, `_opening`, `_correction_reason`, `_reason_type`), backfill of one opening balance per copy in stock at its `createdAt`, `Listing_quantity_max` 999. Rollback `prisma/rollbacks/20261206120000_stock_movements.down.sql`. Seed: opening balance (and a « Erreur de comptage » line when a re-seed changes a quantity).
- Boundaries: dependency-cruiser `inventory-boundaries`, `inventory-public-only` (and `listings-boundaries` allows `inventory/public`, `catalog-no-shelf-no-identity` forbids `inventory`); `inventory/inventory-writes.spec.ts` (stock columns and stock tables written only in `inventory`, and `inventory` writes only stock columns of `Listing`); `listing-writes.spec.ts` lets `inventory` write `Listing`.
- Shared: `packages/shared/src/stock.ts` (`STOCK_RULES`, `STOCK_REASONS`, `stockReasonsFor`) held equal to `inventory/stock-rules.ts` by `stock-rules.spec.ts`.
- Web: the « Stock » cell is the `.qty` stepper (shadcn `Button`, 44 px), staged target in accent; « Corriger un stock » is the sticky side panel at ≥ 901 px and the one `Overlay` below (Drawer ≤ 700 px, Dialog 701–900 px, with its own − / + since the row is under the backdrop); reasons are a shadcn `ToggleGroup` (single, radios) filtered by sign, note a shadcn `Textarea`; « Enregistrer le mouvement » disabled without a change and a reason; success toast and the row shows the new quantity; 409 / 404 toast, staged change dropped, page refreshed. `/seller/stock` → 308 `/seller/books` (`PERMANENT_REDIRECTS` in `lib/navigation.ts`, `redirects()` of `next.config.ts`); the placeholder page and its messages are gone. `fr.json` key `stock`, sent to the client with `myBooks`.

Tests: `apps/api/test/stock-movements.e2e-spec.ts` (criteria 1–6, the database CHECKs), `apps/api/test/migrations/stock-movements.e2e-spec.ts` (backfill, ceiling, rollback refused above 99, re-apply), `apps/api/test/seller-listings.e2e-spec.ts::a copy of 120 opens its stock` (and the 999 bounds), `apps/api/src/inventory/stock-rules.spec.ts`, `apps/api/src/inventory/inventory-writes.spec.ts`, `apps/web/__tests__/stock-correction.test.tsx` (panel at 1440 / drawer at 390 / dialog at 800, staged taps, 409, rules, redirect).

Red → green (behaviour broken, guarding test red, restored, green): conditional `quantity = expectedQuantity` removed → « two identical corrections move the stock once » `[201, 201]`; `@FitsDelta` / `@KeepsStockInBounds` removed → wrong-sign and bounds tests red (« −2 on 1: expected 409 to be 400 »); own-shop condition removed → « another shop is 404 » red; `openingBalance` skipped → « a copy of 120 opens its stock » `expected +0 to be 120`; `quantity:` written in `listing.create` → `inventory-writes.spec` names `listings/seller-listings.service.ts`; catalog importing inventory internals → `inventory-public-only` + `catalog-no-shelf-no-identity` errors; inventory importing listings/shops internals → `inventory-boundaries` errors; panel offering every reason → « the minus shows only the minus reasons » red.

Browser (`cdt`, own databases `binah_e0501`, API 4201, web 3201, host e0501.localhost, a test seller owning seed shop L'Escale): `/seller/stock` lands on `/seller/books` (curl: 308) with « Mes livres » lit. 1440 px: two − on « Petit Pays » (3) → panel « « Petit Pays » : 3 → 1 », « Erreur de comptage », note, saved (movement `MANUAL_ADJUSTMENT COUNT_ERROR −2 → 1` by the seller); − again → « 1 → 0 », only the four « − » reasons, save disabled until a reason; « Vendu en boutique » saved; reader `GET /v1/search?q=petit pays` listed L'Escale's copy before and nothing after; row « Épuisé », − disabled. 390 px: + → bottom drawer « 0 → 1 » with « Erreur de comptage », « Réassort reçu »; saved; − → drawer « 1 → 0 » with the four « − » reasons, save disabled without a reason; « Vendu en boutique » saved, search empty again. No console error. Dev note: Next's Google font fetch times out on this machine through IPv6; the web server ran with `NODE_OPTIONS=--network-family-autoselection-attempt-timeout=500`.

Review round 1 (no P1; every point fixed):

- P2-1 history kept: `inventory/stock-history.ts` `withStockHistory` (exported by `inventory/public`); `MyListingsService.remove` answers 409 `STOCK_HISTORY_KEPT`, `list` / `one` / writes answer `deletable: false`; web maps it to `editor.formErrors.stockHistory` and reads the page again. Tests: `stock-movements.e2e-spec.ts::a corrected copy is never deleted: its history is kept (review P2-1)` (published, −2, withdrawn, reference refused → `deletable: false`, DELETE 409, the movement still there; a corrected draft 409; a draft with its opening balance only deleted, movement gone), `my-books.test.tsx::is not deleted: the API's refusal is said in French and the page is read again`.
- P3-1 `inventory-writes.spec.ts`: `delete` / `deleteMany` in the client pattern, `DELETE FROM` in the SQL one, `setColumns` reads unquoted and aliased columns; fixture cases for each.
- P3-2 a saved quantity keeps the page's quantity it was staged on (`base`): shown only while the page still holds that base, dropped (`settle`) once the page holds another. Test `stock-correction.test.tsx::a saved quantity gives way to the page's own once the page reads the copy again`.
- P3-3 the live region « « Petit Pays » : 2 → 1 » stays mounted in the side panel (the hint before a tap, then the change); the first tap focuses the panel's title; the panel has its own − / +. Test `…::the first tap moves the focus to the side panel; the change is read out by a region already there`.
- P3-4 `seller-listings.e2e-spec.ts::a creation failing after its stock opened leaves neither the copy nor its movement`: a temporary `NOT VALID` CHECK makes the photo row (written after `openingBalance`) fail → 500, no copy, no movement; without it the same creation opens its stock.
- P3-5 `stock-movements.e2e-spec.ts::a stock changed while the correction waits on the row is 409, nothing written`: the test holds the row `FOR UPDATE`, the request waits on it, the test changes the quantity and commits → 409 `STOCK_CHANGED`, no movement.
- P3-6 seed: where a copy's history ends is `SUM(delta)` of its movements (no `createdAt` ordering); run twice on `binah_e0501`, every copy's quantity equals its movement sum (45 / 45).
- `my-books.test.tsx`'s stale « Epic 05's places: no stepper » comment now says the plain number is the render without the stock provider.

Red → green (round 1): delete guard removed → the P2-1 e2e red; `AND "quantity" = expectedQuantity` removed → the P3-5 e2e `expected 201 to be 409` (and the double-tap one `[201, 201]`); old override (`saved[id] ?? quantity`, no settle) → the P3-2 test red; focus effect removed → the P3-3 test red; client/SQL patterns without delete → `inventory-writes.spec` `expected [] to have a length of 1`. Each restored, green. P3-4 is a characterization test of behaviour already right (no red possible without moving `openingBalance` out of the transaction, which the creation could then not open).

### Rollback Notes

- Code: revert the merge (inventory module, listings `writeCopy`, web stepper/panel, redirect, shared rules, depcruise rules).
- Data: `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f apps/api/prisma/rollbacks/20261206120000_stock_movements.down.sql`. Quantities stay; the movements, both enums and the 999 ceiling go (back to 99). It refuses while a copy holds more than 99: lower those first. It deletes its `_prisma_migrations` row so a later deploy re-applies it (re-running the backfill).
- No config or flag. Generated files (`apps/api/openapi.json`, `packages/openapi-client/src/schema.ts`) come back with the revert or `pnpm run generate:api`.
