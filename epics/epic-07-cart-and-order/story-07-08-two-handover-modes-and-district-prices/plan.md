# Plan — Story 07-08

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + one migration (`DeliveryZone` and `Order` carrier columns dropped, `HandoverMode` without `SELLER_PARTNER_DELIVERY`, `DeliveryCarrier` dropped, CHECK `Order_handover_snapshot` rewritten) and `apps/api/prisma/rollbacks/<ts>_two_handover_modes.down.sql`; `apps/api/test/migrations/two-handover-modes.e2e-spec.ts` (pattern: `test/migrations/delivery-settings.e2e-spec.ts`);
- `apps/api/src/shops/{delivery-settings.dto,delivery-settings.service,delivery-options,delivery-rules}.ts` (+ spec), `shops/public/index.ts` (the district grid);
- `apps/api/src/catalog/book-page.dto.ts` (offer `handover` without `carrier`, with the grid), `catalog/in-stock-copies.ts` (seam re-export only);
- `apps/api/src/orders/{handover-choice,checkout.dto,orders.service,new-order-mail}.ts` (+ specs: `handover-choice.spec.ts`, `new-order-mail.spec.ts`), `MODE_OF_CARRIER` removed;
- `apps/api/test/{delivery-settings,checkout,orders,books}.e2e-spec.ts`;
- `packages/shared/src/delivery.ts` (`DELIVERY_CARRIERS`, `carrierNameMax` removed; grid helper if shared), `packages/shared/src/orders.ts` (mode labels);
- web: `apps/web/components/seller/settings/{delivery-settings,zone-editor}.tsx`, `apps/web/lib/seller-delivery.ts`, `apps/web/app/[locale]/(reader)/books/[slug]/receive.tsx` (and the offer row), `apps/web/components/checkout/*`, `apps/web/lib/checkout.ts`, the order page and list of 07-05, 07-07's parcel page if landed;
- `apps/web/messages/{fr,en}.json` (`delivery`, `checkout`, `orders`, seller landing lines quoted in spec.md);
- `apps/web/__tests__/{seller-settings,book-page,checkout}.test.tsx`;
- `docs/product/business-rules.md` (R1), `docs/ideas.md` (automatic pricing, « Plus tard »);
- regenerated `apps/api/openapi.json`, `packages/openapi-client/src/schema.ts`.

Search anchors: `rg -n "carrier|PARTNER|SELLER_PARTNER_DELIVERY|livreur|partenaire|courier" apps packages --glob '!**/generated/**'`; `zoneServes`, `districtKey`, `deliveryOptions`, `offerHandovers`, `HANDOVER_CHANGED`.

Execution mode: `STRICT` (a migration that rewrites order rows and removes an enum value, the fee computation at order creation, a public API field removed). Scout pre-step: `no` (the search anchor lists every file).

Avoid: the cart module; `StockHolds`; the payment-shaped words « Payer N F » (07-04); 07-03's pause and pickup-slot logic; the 12-zone / 30-district caps.

Validation focus: the migration keeps every order's fee, zone label, delay and address; the fee is still recomputed server-side from the district; no carrier wording reaches a buyer in either language.

## Technical Notes

- **Migration** (one folder, timestamp picked when the story starts, after every landed one):
  1. `UPDATE "Order" SET "mode" = 'SELLER_DELIVERY' WHERE "mode" = 'SELLER_PARTNER_DELIVERY'`;
  2. `ALTER TABLE "Order" DROP CONSTRAINT "Order_handover_snapshot"`; drop `Order.carrier`, `Order.carrierName`; re-add the CHECK without `carrier` (same `NOT VALID` / `VALIDATE` pattern as `20261211150000_checkout`);
  3. recreate `HandoverMode`: `ALTER TYPE … RENAME TO "HandoverMode_old"`, `CREATE TYPE "HandoverMode" AS ENUM ('CUSTOMER_PICKUP','SELLER_DELIVERY')`, `ALTER TABLE "Order" ALTER COLUMN "mode" TYPE "HandoverMode" USING "mode"::text::"HandoverMode"`, `DROP TYPE "HandoverMode_old"`;
  4. drop `DeliveryZone.carrier`, `DeliveryZone.carrierName` (and CHECK `DeliveryZone_carrierName_length`), then `DROP TYPE "DeliveryCarrier"`.
  Before step 1, the migration may `RAISE NOTICE` the counts it rewrites (zones in `PARTNER`, orders in `SELLER_PARTNER_DELIVERY`) so the deploy log shows them.
- **Rollback**: recreate `DeliveryCarrier`, add the zone columns back with `SELLER` / « — » for every row, add `SELLER_PARTNER_DELIVERY` back, add the order columns back nullable (`carrier = 'SELLER'` on delivery orders so the old CHECK holds), restore the old CHECK, delete the `_prisma_migrations` row. Lossy on purpose: which zones and orders were « partner » is not restored (the decision removes it; dev and test data only — see Human to-do for production).
- **District grid** (`shops`): `districtGrid(zones)` → `[{ district, zoneId, delay, feeXaf }]` sorted with `localeCompare(…, 'fr', { sensitivity: 'base' })`, plus `rest: { city, zoneId, delay, feeXaf } | null`. Pure, specced. Book page and `GET /v1/checkout` carry it; the web never derives a fee itself (it looks a district up in the grid the API sent, the API recomputes at `POST`).
- **Checkout request**: the body keeps `zoneId` + `feeXaf` + `district` (07-04's stale-choice guard); only the mode enum narrows. The web derives `zoneId` from the picked district through the grid.
- Mode labels: `SELLER_DELIVERY` « Livraison » / « Delivery », `CUSTOMER_PICKUP` « Retrait à la boutique » / « Pickup at the shop », one place (`packages/shared/src/orders.ts` keys → messages).

## Decisions

- **Two modes, the shop delivers itself** *(owner, 12/12/2026, Trello GkguzaAw)*: buyers see « Livraison » or « Retrait à la boutique » only; the « Qui livre » question and `SELLER_PARTNER_DELIVERY` are removed. Supersedes 07-03's carrier decision (« own deliverer or named partner ») and the « The deliverer's name stays with the seller » decision, and 07-04's « Carrier's name stays off the reader's answers » (nothing left to hide).
- **Prices by district = 07-03's zones, no new table** *(owner: « grille quartier → prix construite sur les zones de 07-03 »)*: a zone is the set of districts sharing one price; a district is in one zone only, so the grid district → price is read straight from the zones. A per-district price is a one-district zone. Kept the 12-zone cap (up to 12 distinct prices per shop) — *assumption: enough for a Cameroonian bookshop's delivery area; raising it is a one-line change in `packages/shared/src/delivery.ts` if a seller hits it.*
- **The fee shows on the district pick, not on a separate step** *(owner: « le client voit le prix dès qu'il choisit son quartier »)*: the district is the first field of « Où vous livrer ? »; the book page's drawer shows the whole grid so a reader knows before adding to the cart.
- **Order carrier columns dropped, not kept as history**: they were never shown to a buyer, only the shop knows who it sent, and keeping a column the domain no longer has would make every later story ask what it means. Orders keep their fee, zone label and delay, which is what a buyer and epic 08's ledger need.
- **Combobox for districts** (shadcn `Command` in a `Popover`; `Drawer` on a phone through the `Overlay`): a shop may list up to 360 districts; 07-04's toggle chips do not scale past a dozen.
- **Automatic pricing is « Plus tard »** *(owner)*: written in `docs/ideas.md`, not in this epic.
- **The grid's « Reste de » prices are a list, one per city** *(implementation, 12/12)*: a shop may deliver in two cities, each with its own « Reste de » zone; `rests: RestPrice[]` rather than `rest | null`. The checkout's grid carries each entry's `zoneId` (what `POST /v1/orders` sends); the book page's grid does not (`ZonedDistrictGrid` vs `DistrictGrid`).
- **The checkout zone loses its `mode`** *(implementation)*: every zone is a delivery by the shop (`SELLER_DELIVERY`), so the page no longer reads a mode from the zone; `orderBody` always sends `SELLER_DELIVERY` for a delivery.
- **« Autre quartier » with a district a zone names gets that zone's price** *(spec Edge Cases: one district, one price)*: 07-04's checkout answered « Ce quartier n'est pas livré par ce mode » there; with a single « Livraison » mode the page now resolves the typed district through the grid (`priceOf`, as the API's `priceOfDistrict`) and sends that zone. The 07-04 web test for the refusal was replaced by one for the new rule, not weakened.
- **Combobox inside the phone's drawer** *(implementation)*: the address form already lives in the `Overlay` drawer on a phone; the district list opens as the shadcn `Command` in a `Popover` within it (no drawer over a drawer). The shadcn `command` component was added to `packages/ui` with its `cmdk` dependency (none existed). The search ignores case and accents (`districtKey`), as the API does.
- **Seller wording: « prix » rather than « zone »** *(implementation)*: the settings section reads « Vos prix de livraison par quartier » and « + Ajouter un prix » (spec); the editor's title, save and delete buttons follow (« Ajouter un prix », « Enregistrer le prix », « Supprimer ce prix ») so the button and the dialog it opens say the same thing.
- **English strings written at the merge of develop** *(review round 1)*: 12-03 landed with the whole English catalogue, so the merge wrote English for every 07-08 key (`checkout.from`, `otherDistrict`, `notServed`…, the renamed seller dialog) and deleted the `carrier*` / `SELLER_PARTNER_DELIVERY` / `zoneHint` / `restOf` keys in both languages. Prices use 12-03's `useFormat` (« 1,000 FCFA » under `/en`).
- **Seller dialog labels renamed with the section** *(review round 1, recorded)*: « Ajouter un prix », « Modifier le prix », « Enregistrer le prix », « Supprimer ce prix », « 12 prix au plus. » (en: « Add a fee »…), so the button and the dialog it opens say the same thing.
- **After a 409, the checkout lets go of what the new grid no longer prices** *(review round 1)*: one `adopt(options)` for a 409's options and the page's refreshed ones; a district pick that no longer resolves is cleared (« Payer » then says « Choisissez votre quartier. »), a saved address no longer served gives way to the first served one, else « + Nouvelle adresse ». `check()` also refuses a delivery without a price, so « Payer » is never silent.
- **Served saved addresses first** *(review round 1, spec « offered first »)*: served ones in their order, then the unserved ones (disabled).
- **A free district reads « Gratuit » everywhere** *(review round 1)*: the book page drawer uses the checkout's rule; a cheapest fee of 0 reads « gratuite selon le quartier » (`checkout.fromFree`, `book.receive.deliveryFreeAndPickup`) rather than « dès 0 F » or « dès Gratuit ».
- **Migration after 07-07's** *(review round 1)*: renamed `20261212233000_two_handover_modes` (it shared `20261212230000` with 07-07's `parcel_picking`); round-1 e2e ran on a fresh private `binah4_test`, since `binah3_test` recorded the old name.
- **e2e on a private test database** *(implementation, corrected at review round 2)*: the e2e global setup runs `prisma migrate deploy` on `TEST_DATABASE_URL` (else `DATABASE_URL` renamed `…_test`), and this story's migration drops columns other worktrees still use; the story's e2e ran on private databases (`binah3_test`, then `binah4_test`). Twice the shared `binah_test` got the migration anyway: a first e2e run during the implementation (rolled back at once with the rollback file), and the round-1 closure verify of 22:22Z, launched through plain `heavy` without `TEST_DATABASE_URL`, which migrated it (row `20261212233000_two_handover_modes`); the orchestrator rolled `binah_test` back with the rollback file under its lock. From round 2 on, every e2e and the verify run with `TEST_DATABASE_URL` on `binah4_test`.
- **Start SHA moved to `a25213c`** *(implementation)*: the worktree was fast-forwarded onto `develop` after 14-05 landed (its new-order mail is swept here).

- **One pricing rule for a district, the grid's** *(review round 2, P3)*: `decideHandover` asks `priceOfDistrict(options.grid, city, district)` which zone prices the district and refuses any other zone id; the hand-written `zoneServes` is gone, so the API's order and the book page's grid read the same function. The web keeps its own `priceOf` over the grid the API sends (it cannot import the API).
- **Mode wording guarded in both languages** *(review round 2, P3)*: `delivery-wording.test.ts` requires every `*.modes` list (`checkout`, `orders`, `sellerParcels`, fr and en) to name exactly `HANDOVER_MODES` of packages/shared with one wording per language; `en` now reads « Pickup at the shop » everywhere (`checkout.modes`, `stores.page.pickup`, `sellerSettings.pickup.title` said « bookshop »).
- **A free-text district pays the city's rest price** *(review round 2, P3, accepted)*: under « Autre quartier », a district typed with a typo or a look-alike letter does not match a named district and is priced at « Reste de <ville> ». Accepted at MVP: the gap is a few hundred francs, the order shows the shop the district as typed, and the shop may refuse it; matching look-alike letters would be a later normalisation of `districtKey`.
- **Criterion 8 left to the human** *(review round 2, P2)*: `binah-serve` can point at a private database (the API starts with `node --env-file-if-exists=.env`, and a `DATABASE_URL` already in the environment wins over the file), and `binah4_test` carries the migration; but its seed holds no reader, seller, shop, zone or cart, and this run's brief forbids creating accounts or writing rows there. Unblocked by one of: the owner allowing one reader and one seller (with a shop, a price and a cart) on `binah4_test`, then `DATABASE_URL=<binah4_test> binah-heavy binah-serve <worktree> <out> /fr/checkout` and `cdt`; or the check on the development database once this story has landed and develop's migrations are applied there.

## Security Questions (for the STRICT review)

- Who may act: unchanged (seller writes through `@Roles` + `ownApprovedShop`; the reader's order on their own cart).
- Hostile input: a body with `carrier`, `carrierName` or `SELLER_PARTNER_DELIVERY` is refused (400), never ignored into a default; the fee is never taken from the client (compared, then recomputed).
- Data: the migration rewrites order rows; it runs in one transaction and the e2e proves amounts unchanged.

## Test Plan

- TDD: `delivery-rules.spec.ts` / new `district-grid.spec.ts` (sort, rest of city, one-district zones), `handover-choice.spec.ts` (two modes, district → zone, stale fee), `new-order-mail.spec.ts` (no « coursier »).
- e2e: migration (rewrite, rollback, re-apply), seller zones without carrier (and 400 with it), checkout delivery to a named district and to « Reste de », 400 on the old mode, 409 on a stale fee.
- Web Vitest: settings zone editor (no « Qui livre »), book page drawer grid, checkout (two rows, fee on pick, unserved saved address), a fr/en scan for the forbidden words on these screens.
- Browser: `binah-heavy binah-serve`, `cdt`, seller test account then reader test account, 390 and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | migration and rollback | `apps/api/test/migrations/two-handover-modes.e2e-spec.ts::partner zone and order rewritten, two modes left; rollback restores columns, order amounts intact` |
| 2 | zones without carrier | `apps/api/test/delivery-settings.e2e-spec.ts::zones saved without carrier, read back in order; carrier in the body is 400` |
| 3 | book page grid | `apps/api/test/books.e2e-spec.ts::offer handover carries the district grid, no carrier`; `apps/web/__tests__/book-page.test.tsx::« Recevoir » drawer: two modes, the district grid with delay and fee, no carrier word (fr, en)` |
| 4 | fee on district pick | `apps/web/__tests__/checkout.test.tsx::two modes; picking a district shows its fee and the total at once; « Autre quartier » gives the rest-of-city fee` |
| 5 | order and refusals | `apps/api/test/checkout.e2e-spec.ts::delivery to a rest-of-city district: SELLER_DELIVERY, its fee and label; old mode 400; stale fee 409`; `apps/api/src/orders/handover-choice.spec.ts::district resolves its zone; a stale fee is refused` |
| 6 | unserved saved address | `apps/web/__tests__/checkout.test.tsx::a saved address the shop does not serve is shown, not selectable; pickup stays` |
| 7 | no carrier wording | `apps/web/__tests__/delivery-wording.test.ts::no carrier word in the buyer namespaces of fr.json and en.json`; `apps/api/src/orders/new-order-mail.spec.ts::delivery line says « Livraison », never a courier`; `apps/web/__tests__/seller-settings.test.tsx::zone editor: districts, delay, fee, no « Qui livre »` |
| 8 | boards | browser check (outside verify), recorded in tasks.md `## Result` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then run the rollback file in one transaction (`psql -1 -f apps/api/prisma/rollbacks/<ts>_two_handover_modes.down.sql`): the carrier columns, `DeliveryCarrier` and `SELLER_PARTNER_DELIVERY` come back (zones as `SELLER` « — », delivery orders as `SELLER`), the old CHECK is restored, the `_prisma_migrations` row deleted. Which zones or orders were « partner » is not restored.

## Review findings

### Round 1 — FAIL (money / bypass, then tests; fresh reviewer) — 1 P1

- [x] P1 branch vs develop (f52ac00: 07-07 #98, 12-03 #94) — spec « if 07-07 has landed, its parcel page is swept too » and criterion 7 (fr AND en) not met after merge: `apps/api/test/seller-parcel.e2e-spec.ts:193` writes `carrier: 'SELLER'` (type error); develop's en.json keeps partner/courier wording (`sellerSettings.zones.carriers.*`, `sellerSettings.zone.carrier*`, `checkout.modes.SELLER_PARTNER_DELIVERY`, `checkout.fields.phone`, `sell.steps.hand.body`, `listingForm.delivery.description`, `book.receive.carriers`); `delivery-wording.test.ts` passes only because the branch's en.json lacks `sellerSettings` — fix: merge origin/develop now, resolve `handover-choice.ts`, `orders.service.ts`, `receive.tsx`, `checkout.test.tsx`; drop `carrier` from seller-parcel e2e; write en for every new/renamed key and delete `carrier*` / `SELLER_PARTNER_DELIVERY` keys in fr and en; check 07-07's parcel page; rerun targeted tests
- [x] P2 apps/web/components/checkout/checkout-view.tsx:71-80,158-159 — after a 409 whose grid drops the picked district, « Payer » silently does nothing — fix: reset `pick` / `draft.district` when the pick no longer resolves (or `found.district` when `!price`); web test with a 409 grid without the picked district
- [x] P2 checkout-view.tsx:115,517-518 — saved address no longer served after a 409: hidden-field errors, nothing visible — fix: fall back to the first served address or `"new"`; test
- [~] P2 criterion 8 — browser check of settings, book page, checkout at 390/1440 not done (Command popover inside the vaul drawer on phone) — fix: `binah-heavy binah-serve` on a database that has the migration (a private DB), or a `## Human to-do` line if impossible, stated why — not done: the shared dev DB lacks the migration, a private migrated DB has no account and none may be created; `## Human to-do` (before: deploy) in tasks.md
- [x] P3 migration `20261212230000_two_handover_modes` shares 07-07's timestamp — fix: rename to `20261212233000_…` (folder, rollback file, `MIGRATION` in its test)
- [x] P3 delivery-wording.test.ts:9 — `NAMESPACES` misses `sellerParcel` — fix: add it
- [x] P3 receive.tsx PriceRow / `lowestFee` — 0 F zone reads « 0 F » / « dès 0 F » on the book page but « Gratuit » at checkout — fix: same rule as checkout
- [x] P3 checkout.test.tsx:243 — 409 fixture keeps the same zone ids — fix: new ids in `changed`
- [x] P3 — unserved saved addresses not sorted after served ones (spec « offered first ») — fix: sort, or record the decision
- [x] P3 — no expand/contract on dropped `carrier` columns — fix: say so in Result (old code reads `carrier` until restart; acceptable at MVP); record the renamed seller dialog labels in Decisions

### Round 2 — FAIL (tests/spec, then money/bypass; fresh reviewer) — 1 P1 (process, not code)

- [x] P1 tasks.md `## Result` + plan.md Decisions l.58 — the 22:22Z closure verify ran via plain `heavy` and migrated the shared `binah_test` (row `20261212233000_two_handover_modes`); the story says e2e ran on `binah4_test` only — fix: orchestrator rolls `binah_test` back with the story's down file under its lock (done outside the story); rerun verify with `TEST_DATABASE_URL` on a private migrated DB (`binah4_test`), never `binah_test`; correct Result and Decisions
- [x] P2 apps/web/components/checkout/checkout-view.tsx + __tests__/checkout.test.tsx + lib/checkout.ts — develop moved (12-02 #96): merge conflicts in the 409 branch (`adopt()` vs `errorText(tAll, outcome.failure)`), `OrderFailure.failure: ApiFailure`, `orderBody` extra arg; 409 tests assert the API message as toast (12-02 forbids it) — fix: merge origin/develop, route 409 through `errorText`, adapt `orderBody` and the 3 HANDOVER_CHANGED/CART_CHANGED tests
- [~] P2 criterion 8 `[~]` — reason « no account created » contradicts the owner's standing permission (dev test accounts allowed, one per role, reused); vaul drawer + Popover/Command on phone not covered by jsdom — fix: browser check via `binah-serve` on a private migrated DB if binah-serve can target it, with reused test accounts noted in Result; otherwise document precisely why it cannot — `[~]`: binah-serve can target `binah4_test` via `DATABASE_URL`, but it holds no account, shop or cart and creating them is outside this brief; the exact unblock is in Decisions « Criterion 8 left to the human »; Human to-do kept
- [x] P3 apps/api/src/shops/public/index.ts:43 — `priceOfDistrict` dead in production (API uses `zoneServes`, web its own `priceOf`) — fix: use it in `decideHandover` (`priceOfDistrict(grid, city, district)?.zoneId === choice.zoneId`) or delete it with its spec
- [x] P3 packages/shared/src/orders.ts:40 — `HANDOVER_MODES` only used by a test — fix: assert in delivery-wording.test.ts that every `*.modes` (fr+en) has exactly these keys, or remove it
- [x] P3 apps/web/__tests__/delivery-wording.test.ts:32-38 — misses `en.checkout.modes` and `sellerParcels.modes`; en.json:1438 « Pickup at the bookshop » vs « Pickup at the shop » — fix: align string, add assertions
- [x] P3 receive.tsx:92 — only zone = « Reste de Yaoundé » (`allDistricts`, « Tous les quartiers de Yaoundé · 2 000 F ») untested — fix: add the drawer test case
- [x] P3 free-text district (« Autre quartier ») — typo/homoglyph pays the « Reste de » price instead of the named district's (07-04 residue) — fix: record the decision in Decisions, or show the seller the order was priced at « Reste de »

### Round 3 — PASS (security/bypass, then tests/spec; fresh reviewer) — 0 P1, 0 P2

- [x] P3 apps/web/__tests__/checkout.test.tsx:269-277 — HANDOVER_CHANGED 409 fixture's API `message` equals the catalogue sentence, so showing the API message again would still pass — fix: distinct API message in the fixture + `expect(toast.error).not.toHaveBeenCalledWith(<API message>)`, as CART_CHANGED (l.380) and SHOP_PAUSED (l.548) do — done: fixture message « API wording that must never reach the screen », asserted never toasted
- [x] P3 checkout-view.tsx:655 + book drawer grid — a named district shows without its city; a shop serving two cities with the same district name shows two identical lines with different prices — fix: city as subtitle when the grid spans more than one city, or accept in Decisions — done: `gridSpansCities` (lib/checkout.ts); over two cities a named district reads « Akwa, Douala » (`book.receive.districtInCity`, fr+en) in the combobox, its trigger and the book drawer; one city unchanged; tests red then green (checkout, book-page)
- [x] note tasks.md — `ai-flow harness preflight --story` and « Commands of plan.md green » unticked though verify is green — fix at closure
