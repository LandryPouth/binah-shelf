# Tasks — Story 07-08

## Status: in-progress

## Pre-Implementation

- [x] Stories 07-04, 07-05 and 07-06 landed on `develop` (check with `ai-flow status`, never a grep of `## Status`); otherwise stop. Note whether 07-07 has landed (its parcel page is then swept too)
- [x] Read this story's `spec.md` and `plan.md`, boards Vendeur-reglages(-mobile), Livre(-mobile), Checkout, Checkout-mobile, Checkout-recevoir-mobile, and Trello card GkguzaAw
- [x] Targeted discovery: `rg -n "carrier|PARTNER|SELLER_PARTNER_DELIVERY|livreur|partenaire|courier" apps packages --glob '!**/generated/**'` — every hit is in scope or explained in `## Result`
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing tests first: migration e2e, `district-grid` spec, `handover-choice` spec (two modes), checkout e2e (old mode 400, rest-of-city fee), mail spec, web wording scan
- [x] Migration and rollback file (plan.md « Technical Notes »); schema; Prisma client regenerated
- [x] `shops`: DTO and service without carrier, `districtGrid` in `deliveryOptions` / `offerHandovers`; `catalog` seam; `orders`: `handover-choice`, checkout DTO, `orders.service`, `new-order-mail`; OpenAPI regenerated (`heavy pnpm run generate:api`)
- [x] Web: settings zone list and editor; book page « Recevoir » drawer with the grid; checkout two modes, district combobox first, fee on pick, unserved saved address; order page and list labels; 07-07 parcel page labels if landed; fr + en messages
- [x] `docs/product/business-rules.md` R1; `docs/ideas.md` « Prix de livraison automatique (plus tard) »

## Validation

- [ ] Commands of `plan.md` green, via `heavy` (one verify at close)
- [ ] Browser at 390 px and 1440 px via `binah-heavy binah-serve` and `cdt`: seller settings « Livraison », book page drawer, checkout delivery (named district, « Autre quartier ») then pickup, in `/fr` and `/en`

## Human to-do

- [ ] (before: deploy) Avant de déployer en production, compter sur la base de production `SELECT count(*) FROM "DeliveryZone" WHERE carrier = 'PARTNER'` et `SELECT count(*) FROM "Order" WHERE mode = 'SELLER_PARTNER_DELIVERY'` : la migration les réécrit en « Livraison » et le nom du coursier partenaire est perdu ; si une boutique réelle en a, la prévenir.

## Result

Two handover modes (`CUSTOMER_PICKUP`, `SELLER_DELIVERY`), no carrier anywhere, and the district grid (07-03's zones read district → price) on the book page and at checkout. 07-07 had not landed: no parcel page to sweep.

- **Data**: migration `20261212230000_two_handover_modes` (partner orders → `SELLER_DELIVERY`, carrier columns and `DeliveryCarrier` dropped, `HandoverMode` rebuilt with two values, snapshot CHECK without carrier, `NOT VALID` then `VALIDATE`); rollback file `prisma/rollbacks/20261212230000_two_handover_modes.down.sql`, tested by the migration e2e (apply, rollback, re-apply).
- **API**: `shops/district-grid.ts` (`districtGrid`, `priceOfDistrict`), grid in `deliveryOptions`, `offerHandovers`, `checkoutOptions`; seller zones DTO without carrier (400 with it); `handover-choice` resolves the zone from the district, one mode for a delivery; new-order mail « Livraison à X ». OpenAPI and client regenerated.
- **Web**: settings « Vos prix de livraison par quartier » without « Qui livre »; book page drawer with the grid in two sections; checkout with two rows (« Livraison · dès N F » until a district is picked), the district combobox (shadcn `Command` in a `Popover`, added to `packages/ui` with `cmdk`), « Autre quartier de <ville> » with its free field, saved addresses with their price or « La boutique ne livre pas à X » (disabled); mode labels « Livraison » / « Retrait à la boutique » in `checkout`, `orders`, `sellerParcels`; seller copy without partner.
- **Docs**: business rule R1 rewritten; « Prix de livraison automatique » in `docs/ideas.md` (Plus tard).

Tests run (targeted, no verify yet): API units (`vitest run src/...`: district-grid, handover-choice, new-order-mail, delivery-rules and the rest of `src/`: 26 files, 125 tests); API e2e on the private `binah3_test` (migration, delivery-settings, checkout, books, contact-guard, new-order-email, orders, reader-orders, seller-orders); web Vitest (checkout, rate-limited, seller-settings, book-page, orders, seller-parcels, json-ld, seo-metadata, books-client, client-messages, delivery-wording); `tsc --noEmit` web and ui; `check-tokens`, `check-messages`, `check-native-elements`, `check-project-name`.

Browser check (criterion 8): **not done in this pass.** `binah-serve` runs the API on the shared development database (`apps/api/.env`), which still has the carrier columns and the three-value enum; this story's code writes zones and orders the old schema refuses (the NOT NULL carrier and the old snapshot CHECK), and migrating the shared database would break the other worktrees still on the old schema. To do at the close, on a database migrated with this story (a private one, or the dev database once develop carries the migration).

Remaining risks: the English strings of `checkout`, `sellerSettings`, `sell`, `listingForm` wait for 12-03 (French fallback under `/en`); criterion 8 unchecked.

### Rollback Notes

Revert the merge, then `psql -1 -f apps/api/prisma/rollbacks/20261212230000_two_handover_modes.down.sql` (plan.md « Rollback »): carrier columns, `DeliveryCarrier` and `SELLER_PARTNER_DELIVERY` back, zones as `SELLER` « — »; which zones or orders were « partner » is not restored. The `cmdk` dependency goes with the revert.

## Acceptance Traceability

- `apps/api/test/migrations/two-handover-modes.e2e-spec.ts::partner zone and order rewritten, two modes left; rollback restores columns, order amounts intact`
- `apps/api/test/delivery-settings.e2e-spec.ts::zones saved without carrier, read back in order; carrier in the body is 400`
- `apps/web/__tests__/book-page.test.tsx::« Recevoir » drawer: two modes, the district grid with delay and fee, no carrier word (fr, en)`
- `apps/web/__tests__/checkout.test.tsx::two modes; picking a district shows its fee and the total at once; « Autre quartier » gives the rest-of-city fee`
- `apps/api/test/checkout.e2e-spec.ts::delivery to a rest-of-city district: SELLER_DELIVERY, its fee and label; old mode 400; stale fee 409`
- `apps/web/__tests__/checkout.test.tsx::a saved address the shop does not serve is shown, not selectable; pickup stays`
- `apps/web/__tests__/delivery-wording.test.ts::no carrier word in the buyer namespaces of fr.json and en.json`
- browser check (outside verify): Vendeur-reglages(-mobile), Checkout, Checkout-mobile, Checkout-recevoir-mobile — see `## Result`
