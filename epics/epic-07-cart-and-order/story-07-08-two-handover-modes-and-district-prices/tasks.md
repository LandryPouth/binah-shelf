# Tasks — Story 07-08

## Status: done

## Pre-Implementation

- [x] Stories 07-04, 07-05 and 07-06 landed on `develop` (check with `ai-flow status`, never a grep of `## Status`); otherwise stop. Note whether 07-07 has landed (its parcel page is then swept too)
- [x] Read this story's `spec.md` and `plan.md`, boards Vendeur-reglages(-mobile), Livre(-mobile), Checkout, Checkout-mobile, Checkout-recevoir-mobile, and Trello card GkguzaAw
- [x] Targeted discovery: `rg -n "carrier|PARTNER|SELLER_PARTNER_DELIVERY|livreur|partenaire|courier" apps packages --glob '!**/generated/**'` — every hit is in scope or explained in `## Result`
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing tests first: migration e2e, `district-grid` spec, `handover-choice` spec (two modes), checkout e2e (old mode 400, rest-of-city fee), mail spec, web wording scan
- [x] Migration and rollback file (plan.md « Technical Notes »); schema; Prisma client regenerated
- [x] `shops`: DTO and service without carrier, `districtGrid` in `deliveryOptions` / `offerHandovers`; `catalog` seam; `orders`: `handover-choice`, checkout DTO, `orders.service`, `new-order-mail`; OpenAPI regenerated (`heavy pnpm run generate:api`)
- [x] Web: settings zone list and editor; book page « Recevoir » drawer with the grid; checkout two modes, district combobox first, fee on pick, unserved saved address; order page and list labels; 07-07 parcel page labels if landed; fr + en messages
- [x] `docs/product/business-rules.md` R1; `docs/ideas.md` « Prix de livraison automatique (plus tard) »

## Validation

- [x] Commands of `plan.md` green, via `heavy` (one verify at close) — `.coding-flow/runs/2026-12-12T23-36-52-983Z-verify.json`, on the private `binah4_test`
- [~] Browser at 390 px and 1440 px via `binah-heavy binah-serve` and `cdt`: seller settings « Livraison », book page drawer, checkout delivery (named district, « Autre quartier ») then pickup, in `/fr` and `/en` — not done, see `## Human to-do` and plan.md Decisions « Criterion 8 left to the human »

## Human to-do

- [ ] (before: deploy) Avant de déployer en production, compter sur la base de production `SELECT count(*) FROM "DeliveryZone" WHERE carrier = 'PARTNER'` et `SELECT count(*) FROM "Order" WHERE mode = 'SELLER_PARTNER_DELIVERY'` : la migration les réécrit en « Livraison » et le nom du coursier partenaire est perdu ; si une boutique réelle en a, la prévenir.
- [ ] (before: deploy) Vérification navigateur du critère 8, à 390 px et 1440 px, sur une base qui porte la migration `20261212233000_two_handover_modes` : réglages vendeur (« Vos prix de livraison par quartier », ajouter / modifier un prix), page livre (tiroir « Recevoir » avec la grille), checkout (« Livraison · dès N F », le combobox des quartiers, « Autre quartier »), et sur téléphone le popover `Command` ouvert dans le tiroir « Adresse » (pas coupé, défilable, clavier). Pas fait ici : la base de dev partagée n'a pas la migration et ne doit pas être migrée tant que d'autres worktrees sont sur l'ancien schéma ; la base privée migrée `binah4_test` (que `binah-serve` peut viser par `DATABASE_URL`) n'a ni compte ni boutique, et ce run ne devait en créer aucun. Pour la faire : autoriser un lecteur et un vendeur de test sur `binah4_test`, ou la faire sur la base de dev une fois la story fusionnée et la migration appliquée (plan.md, Decisions « Criterion 8 left to the human »).

## Result

Two handover modes (`CUSTOMER_PICKUP`, `SELLER_DELIVERY`), no carrier anywhere, and the district grid (07-03's zones read district → price) on the book page and at checkout. 07-07 and 12-03 landed during the review: develop was merged in (d5238e4) and 07-07's parcel page swept (its e2e no longer writes `carrier`, `sellerParcel` joined the wording guard).

- **Data**: migration `20261212233000_two_handover_modes` (partner orders → `SELLER_DELIVERY`, carrier columns and `DeliveryCarrier` dropped, `HandoverMode` rebuilt with two values, snapshot CHECK without carrier, `NOT VALID` then `VALIDATE`); rollback file `prisma/rollbacks/20261212233000_two_handover_modes.down.sql`, tested by the migration e2e (apply, rollback, re-apply).
- **API**: `shops/district-grid.ts` (`districtGrid`, `priceOfDistrict`), grid in `deliveryOptions`, `offerHandovers`, `checkoutOptions`; seller zones DTO without carrier (400 with it); `handover-choice` resolves the zone from the district, one mode for a delivery; new-order mail « Livraison à X ». OpenAPI and client regenerated.
- **Web**: settings « Vos prix de livraison par quartier » without « Qui livre »; book page drawer with the grid in two sections; checkout with two rows (« Livraison · dès N F » until a district is picked), the district combobox (shadcn `Command` in a `Popover`, added to `packages/ui` with `cmdk`), « Autre quartier de <ville> » with its free field, saved addresses with their price or « La boutique ne livre pas à X » (disabled); mode labels « Livraison » / « Retrait à la boutique » in `checkout`, `orders`, `sellerParcels`; seller copy without partner.
- **Docs**: business rule R1 rewritten; « Prix de livraison automatique » in `docs/ideas.md` (Plus tard).

Tests run during the implementation (targeted): API units (`vitest run src/...`: district-grid, handover-choice, new-order-mail, delivery-rules and the rest of `src/`: 26 files, 125 tests); API e2e on the private `binah3_test` (migration, delivery-settings, checkout, books, contact-guard, new-order-email, orders, reader-orders, seller-orders); web Vitest (checkout, rate-limited, seller-settings, book-page, orders, seller-parcels, json-ld, seo-metadata, books-client, client-messages, delivery-wording); `tsc --noEmit` web and ui; `check-tokens`, `check-messages`, `check-native-elements`, `check-project-name`.

Browser check (criterion 8): **not done.** `binah-serve` can target the migrated private `binah4_test` (a `DATABASE_URL` in the environment wins over `.env`), but its seed holds no reader, seller, shop, zone nor cart, and this run may create neither accounts nor rows: the screens cannot be reached signed in. What would unblock it is in plan.md Decisions; left as a `## Human to-do` (before: deploy).

Review round 1 fixes: the merge of develop (12-03's `useFormat` in `receive.tsx` and `checkout-view.tsx`, English written for every 07-08 key, every `carrier*` / `SELLER_PARTNER_DELIVERY` key gone in fr and en); after a 409 the checkout lets go of a district or saved address the new grid no longer prices (fallback to the first served address, or « Choisissez votre quartier. » on « Payer »); served saved addresses listed first; a 0 F fee reads « Gratuit » on the book page as at checkout (« gratuite selon le quartier » for a cheapest fee of 0); migration renamed `20261212233000_…` so it runs after 07-07's `parcel_picking`.

Tests run after the round-1 fixes: web Vitest checkout (26), book-page, seller-parcel, seller-parcels, delivery-wording, client-messages, seller-settings, orders; API units handover-choice, district-grid, new-order-mail, delivery-rules (4 files, 32 tests); API e2e on the private `binah4_test` (seller-parcel, books, checkout, delivery-settings, and the migrations two-handover-modes, parcel-picking, checkout, delivery-settings: 8 files, 46 tests); `tsc --noEmit` web and api.

Dropped `carrier` columns have no expand/contract step: an API process still on the old code reads and writes `carrier` until it restarts on the new build, so orders made in that window fail. Acceptable at MVP (one instance, deploy restarts it, no traffic yet); a later destructive column change on live traffic needs the two-step deploy.

Shared test database: the round-1 closure verify (22:22Z) ran through plain `heavy` and migrated the shared `binah_test` with this story's migration (it said otherwise here before); the orchestrator rolled it back with the rollback file. Round-2 e2e and verify ran on `binah4_test` through `TEST_DATABASE_URL`.

Review round 2 fixes: develop merged again (12-02's server codes: a 409 shows its code's sentence through `errorText`, 12-02's seller-settings tests follow the renamed price dialog); `decideHandover` prices a district through `priceOfDistrict` (`zoneServes` removed); the wording test covers every `*.modes` in fr and en against `HANDOVER_MODES`, and `en` says « Pickup at the shop » everywhere; a drawer test for a shop whose only price is « Reste de Yaoundé »; the free-text district case recorded in Decisions.

Remaining risks: criterion 8 (browser check at 390 / 1440, the `Command` popover inside the phone drawer) waits for the human to-do below; the carrier columns' drop without expand/contract (above).

### Rollback Notes

Revert the merge, then `psql -1 -f apps/api/prisma/rollbacks/20261212233000_two_handover_modes.down.sql` (plan.md « Rollback »): carrier columns, `DeliveryCarrier` and `SELLER_PARTNER_DELIVERY` back, zones as `SELLER` « — »; which zones or orders were « partner » is not restored. The `cmdk` dependency goes with the revert.

## Acceptance Traceability

- `apps/api/test/migrations/two-handover-modes.e2e-spec.ts::partner zone and order rewritten, two modes left; rollback restores columns, order amounts intact`
- `apps/api/test/delivery-settings.e2e-spec.ts::zones saved without carrier, read back in order; carrier in the body is 400`
- `apps/web/__tests__/book-page.test.tsx::« Recevoir » drawer: two modes, the district grid with delay and fee, no carrier word (fr, en)`
- `apps/web/__tests__/checkout.test.tsx::two modes; picking a district shows its fee and the total at once; « Autre quartier » gives the rest-of-city fee`
- `apps/api/test/checkout.e2e-spec.ts::delivery to a rest-of-city district: SELLER_DELIVERY, its fee and label; old mode 400; stale fee 409`
- `apps/web/__tests__/checkout.test.tsx::a saved address the shop does not serve is shown, not selectable; pickup stays`
- `apps/web/__tests__/delivery-wording.test.ts::no carrier word in the buyer namespaces of fr.json and en.json`
- `apps/web/__tests__/checkout.test.tsx::409 HANDOVER_CHANGED whose grid drops the picked district: the pick is cleared, « Payer » says « Choisissez votre quartier. » instead of doing nothing (review round 1, P2)`
- `apps/web/__tests__/checkout.test.tsx::409 HANDOVER_CHANGED that stops serving the chosen saved address: the next served one is chosen, « Payer » sends it (review round 1, P2)`
- browser check (outside verify): Vendeur-reglages(-mobile), Checkout, Checkout-mobile, Checkout-recevoir-mobile — see `## Result`
