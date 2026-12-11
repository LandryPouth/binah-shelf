# Plan — Story 07-03

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a migration (`DeliveryZone`, `PickupHours`, the `Store` pause and note columns, enums) and its rollback file;
- `apps/api/src/shops/{delivery-settings.controller,delivery-settings.service,delivery-settings.dto,delivery-options}.ts`, `delivery-rules.ts` (+ spec), exported from `apps/api/src/shops/public/index.ts`;
- `apps/api/src/catalog/book-page.ts` / `book-page.dto.ts` (the offer's `handover`, read through `shops/public` seam functions, as `approvedShop()` is);
- `apps/api/src/cart/cart.service.ts` (`SHOP_PAUSED`);
- `apps/api/test/delivery-settings.e2e-spec.ts`;
- `packages/shared/src/delivery.ts` (delay labels, fee bounds, held equal to the API by a spec);
- `apps/web/app/(seller)/seller/settings/page.tsx`, `apps/web/components/seller/settings/*`, `apps/web/lib/seller-delivery.ts`;
- `apps/web/app/(reader)/books/[slug]/offer-row.tsx` (« Recevoir » row and drawer);
- `apps/web/__tests__/seller-settings.test.tsx`, `apps/web/__tests__/book-page.test.tsx`, `apps/web/messages/fr.json` (`delivery`);
- regenerated OpenAPI files.

Search anchors: `ownApprovedShop` (`shops/own-shop.ts`), `storefront.service.ts` (a seller writing their own shop, 03-07 / 04-11), `approvedShop()` in `catalog/in-stock-copies.ts` (the catalog's seam into `shops`), `packages/shared/src/listings.ts` ↔ `listing-rules.ts`, `requireRole` in the seller pages.

Execution mode: `STRICT` (migration, seller-owned writes, a field on the public book page). Scout pre-step: `no`.

Avoid: `Store.hours` and the storefront (03-07); the payout and team tabs; `apps/web/components/cart/*` (story 07-02).

Validation focus: only the owner of an approved shop writes; zones validated server-side; the book page's line comes from the API; the slot computation in Africa/Douala.

## Technical Notes

- Half-days: morning = opening to 12 h, afternoon = 12 h to closing (a day open only one side has one slot); « Aujourd'hui » starts at the next quarter hour. Computed by `deliveryOptions(storeId, now)` in `shops`, tested with a fixed `now`.
- Delay labels: « Aujourd'hui », « Demain », « Sous 48 h », « 3 à 4 jours » (board Vendeur-reglages).

## Decisions

- **Delivery settings live in `shops`**, which owns `Store` (dossier §13.3 puts « zones et options de remise » under `stores`). No new module, so no new boundary. `orders` and `catalog` read them through `shops/public`.
- **A zone is the unit of fee**: the reader's district selects a zone, the zone gives the carrier and the fee. Two zones may cover the same city with different carriers (own deliverer for close districts, partner for the rest).
- **Zones saved as a whole list** (one PUT, replaced in a transaction): the order the seller sees is the order readers see, with no partial state.
- **The partner is a name, not an integration**: the platform runs no delivery network (§8.1).

- **Owner's decisions of 07/12/2026** (questions 6, 7, 10): a zone = districts or « Reste de <ville> », own deliverer or named partner, one of 4 delays, fee 0–50 000 F, the whole fee to the shop; pickup always offered; time slots for pickup only (next 3 open half-days), a delivery shows its zone's delay; the weekly grid stays separate from the storefront's one-line « Horaires » (`Store.hours`, 03-07).

- **Early start before 07-01 (orchestration decision, 11/12/2026)**: 07-03 started while 07-01 (cart) was not on `develop`. Everything that does not need the cart is built here; `apps/api/src/cart` and « Ajouter au panier » are not touched. Criterion 5's cart half (409 `SHOP_PAUSED` on `PUT /v1/cart/items`, no « Ajouter au panier » on a paused offer) is done after 07-01 lands, by merging `develop`; until then criterion 5 stays unticked. `shops/public` already exports what the cart will call (`deliveryOptions(...).paused`, `pausedNow`). **Update 11/12**: 07-01's branch (still in review) merged into this one (4ca9255) instead of waiting for `develop`, by orchestration decision; the cart reads the pause through `catalog/public` (`CatalogCopiesService.pausedUntil` → `shops/public` `ordersPausedUntil`), since rule `cart-boundaries` forbids `shops/public` to `cart`. `SHOP_PAUSED` comes after `COPY_UNAVAILABLE` for a copy not public (a shop not approved is never named) and before the stock check.
- **No stored zone label**: a zone's title is derived — its districts joined, or « Reste de <ville> ». One less free text to bound and translate; the board's titles all read this way.
- **The deliverer's name stays with the seller**: `carrierName` is in `GET /v1/seller/delivery` only; the book page and `deliveryOptions` give the carrier kind (« par le livreur de la boutique », « coursier partenaire »), never a name.
- **No on/off switch per zone** (the board draws one): a zone the seller no longer serves is deleted; a switched-off zone would be a second state for every reader of zones (cart, checkout) with no criterion asking for it.
- **A pause hides itself once past**: `GET /v1/seller/delivery` and the book page show a pause only until its last day (inclusive, Douala calendar); a pause to come shows on the settings page, not on the book page. Dates are `date` columns, read in Africa/Douala (UTC+1, no DST).
- **Dates and hours are chosen in shadcn Selects**, never the browser's date or time picker (rule ui-no-native-components): the pause from the next 60 days, hours by half-hour.
- **Book page reads the handover through the catalog seam** (`catalog/in-stock-copies.ts` re-exports `offerHandovers` from `shops/public`): dependency-cruiser's `catalog-shops-seam-only` stays green.
- **Settings writes lock the shop `FOR NO KEY UPDATE`** (review 07-03 P2): `ownApprovedShop(tx, id, { lock: 'update' })` in the three PUTs, so two saves of one shop (double click, two tabs) run one after the other — no deadlock from `FOR SHARE` then `UPDATE "Store"`, no `(storeId, position)` clash from two `deleteMany`/`createMany`. `NO KEY UPDATE` still lets the zone and hour inserts take their `FOR KEY SHARE` on the shop. Copies, photos and stock keep `FOR SHARE`: their writes of one shop may run side by side.
- **The 403 on the delivery settings speaks of delivery** (review 07-03 P3): « … pour régler sa livraison et son retrait », same code `SHOP_NOT_APPROVED`.
- **A pause still lets a reader lower a line** (review 07-03 P3): `PUT /v1/cart/items` during a pause is 200 only for a quantity below the line's, checked under the cart's lock; a new line, the same quantity or a raise stay 409 `SHOP_PAUSED`.
- **The pause at order time is 07-04's** (review 07-03 P3): the cart reads the pause before its transaction, and `POST /v1/orders` does not read it yet; 07-04 criterion 7 checks it inside the order's transaction. 07-03 does not ship to production without 07-04 (`## Human to-do` in tasks.md, review 07-03 round 2 P2).
- **Migration order on the dev DB** (review 07-03 P3): 07-03's migration was applied to `binah` before 07-01's (early start); the two touch different tables, and CI and production apply them in name order. No code change.

- **Desktop side column written under the Tabs' attribute selectors** (browser check at close): the shadcn Tabs root has `data-horizontal:flex-col` and its list `group-data-horizontal/tabs:h-8`; a bare `desktop:flex-row` loses to their attribute selector, so the 1440 px layout stacked the sections above the content. The page writes `desktop:data-horizontal:flex-row` and `desktop:group-data-horizontal/tabs:{h-fit,flex-col}` (list 220 px, the board's column); `packages/ui` is unchanged.

## Security Questions (for the STRICT review)

- Who may act: the owner of an approved shop, on their own shop, through `@Roles` and `ownApprovedShop` in the write's transaction.
- Hostile input: free text (districts, labels, notes) trimmed and bounded; fees integers in range; dates validated.
- Public surface: only modes, fees, delays, districts and the pickup address. The address is already public on the storefront. No phone and no deliverer phone.

## Test Plan

- TDD for validation, ownership and the slot computation.
- Web Vitest: zone editor (add, edit, delete), hours, pause, the book page's « Recevoir » row and drawer.
- Browser: `cdt` as an existing seller test account, then as a reader, at 390 and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | zones saved in order | `apps/api/test/delivery-settings.e2e-spec.ts::owner saves zones, read back in order`; `apps/web/__tests__/seller-settings.test.tsx::adds a zone: the whole ordered list is sent; the list shown is the API's` |
| 2 | others refused | `apps/api/test/delivery-settings.e2e-spec.ts::other owner, reader, unapproved shop 403; no session 401` |
| 3 | validation | `apps/api/test/delivery-settings.e2e-spec.ts::fee, districts and zone count bounds`; `apps/api/test/migrations/delivery-settings.e2e-spec.ts::zones, hours, note and pause are held by their CHECKs; the rollback reverses them and leaves the shop` |
| 4 | pickup slots | `apps/api/test/delivery-settings.e2e-spec.ts::deliveryOptions: an approved shop’s modes, pickup slots and pause at a fixed now; null for a shop not approved`; `apps/api/src/shops/delivery-rules.spec.ts::next three open half-days: a Friday at 17 h 30 in Douala` |
| 5 | pause | `apps/api/test/delivery-settings.e2e-spec.ts::book page: « Recevoir » from the shop’s zones; pickup only without; a pause today`; `apps/web/__tests__/book-page.test.tsx::a shop's orders paused today: « Commandes en pause jusqu’au … » in place of « Recevoir »`; `apps/web/__tests__/book-page.test.tsx::a shop's orders paused today: no « Ajouter au panier » on its offer, the other shops keep theirs`; `apps/api/test/cart.e2e-spec.ts::a shop whose orders are paused today is 409 SHOP_PAUSED and the cart is unchanged; before or after the pause, the copy is added (story 07-03)` |
| 6 | book page « Recevoir » | `apps/web/__tests__/book-page.test.tsx::« Recevoir » (story 07-03): the shop's cheapest delivery and free pickup; its drawer lists every mode` |
| 7 | boards | `apps/web/__tests__/seller-settings.test.tsx::the header, the zones in order with who delivers, the delay and the fee`; `apps/web/__tests__/seller-settings.test.tsx::« Retrait & horaires »: the address and note, the week with « Fermé », the pause row`; `apps/web/__tests__/seller-settings.test.tsx::desktop: the sections sit in a side column beside the content (board's 220 px column), not above it`; browser, outside verify (11/12, headless Chromium via Playwright, the `cdt` daemon being down; dev servers 8073/3073 started and stopped in one `heavy`): as seller (test.seller.0703, L’Escale) at 390 px the two tabs « Livraison », « Retrait & horaires » side by side, zones with who delivers, delay and fee, the week with « Fermé », « Fermeture exceptionnelle »; at 1440 px the same two sections in a 220 px side column with the content beside (first run showed them stacked above the content: fixed, see Decisions); no other tab, no horizontal scroll, no native select/date/time. Book page `petit-pays` as seller and signed-out reader at both widths: « Recevoir · Livraison dès 1 000 F · Retrait gratuit » and its drawer (two zones, pickup with the note); paused today: « Commandes en pause jusqu’au 13 déc. », no « Recevoir », no « Ajouter au panier » |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the rollback file in one transaction (`psql -1`): it drops `DeliveryZone`, `PickupHours`, the `Store` pause and note columns and their enums, and deletes the migration's `_prisma_migrations` row. Shops' delivery settings are lost. Orders keep their snapshot (07-04).

## Review findings

### Round 1 — PASS with P2 (security angle)

- [x] P2 apps/api/src/shops/delivery-settings.service.ts:58-100 — two concurrent saves by the same seller end in a 500 (FOR SHARE then store.update → deadlock 40P01; putZones deleteMany/createMany → unique (storeId, position) clash) — fix: lock the shop FOR UPDATE (or FOR NO KEY UPDATE) in the three writes (variant of ownApprovedShop), e2e with two parallel PUTs per endpoint returning 200/200
- [x] P2 apps/api/src/shops/delivery-options.ts:73-84 — criterion 4 ticked but `deliveryOptions` is never called by a test (APPROVED filter, pause, pickup address) — fix: integration/e2e test reading deliveryOptions (approved vs pending shop, paused, slots, pickup address), and point the traceability line at it
- [x] P2 spec.md Requirements — still asks for `label ≤ 60` on DeliveryZone and `handover.paused` — fix: amend the spec to match the plan decisions (no label, `pausedUntil`)
- [x] P3 Human to-do line of criterion 7 points at a scratchpad script — fix: the orchestrator runs the browser check and ticks the criterion; remove the line, or describe the steps in plain words
- [x] P3 403 SHOP_NOT_APPROVED message says « pour mettre des livres en vente » on delivery settings — fix: a message that fits delivery settings (or a neutral one), test updated
- [x] P3 a line already in the cart cannot be lowered or removed during a pause (PUT → 409) — fix: allow a PUT that lowers the quantity during a pause (no new reservation), keep 409 for a raise or a new line; test
- [x] P3 pause not read inside the cart transaction; POST /v1/orders does not check the pause — fix: none here, recorded in Decisions as 07-04 criterion 7 (07-03 does not ship to prod without 07-04)
- [x] P3 dev DB migration order (07-03 applied before 07-01) — fix: none in code; note in Decisions (CI/prod order is correct)

### Round 2 — PASS (tests/spec angle), HEAD 05d5a1e

Fresh reviewer, blind on the full diff, then round 1 checked: all 8 round-1 findings fixed. 0 P1. Two consecutive PASS (security, then tests/spec): the STRICT review loop is closed; the findings below are fixed without a new reviewer.

- [x] P2 plan.md:49 — « 07-03 does not ship to production without 07-04 » is prose only; `POST /v1/orders` does not read the pause until 07-04 — fix: `## Human to-do` line `- [ ] (before: deploy) Ne pas déployer develop en production entre la fusion de 07-03 et celle de 07-04 (la commande ne lit pas encore la pause)` — done: line added under `## Human to-do` in tasks.md; Decisions point at it
- [x] P3 apps/api/test/cart.e2e-spec.ts:110-145 — the check order (not public → COPY_UNAVAILABLE → SHOP_PAUSED → stock) is not pinned — fix: assert a paused shop not approved (pending or CHANGES_REQUESTED) gives 409 COPY_UNAVAILABLE, and a paused shop asked 5 with a stock of 3 gives SHOP_PAUSED — done: asserts added (more than the stock while paused → SHOP_PAUSED; PENDING and CHANGES_REQUESTED while paused → COPY_UNAVAILABLE); both swaps of the check order turn the test red, then reverted
- [x] P3 apps/api/src/shops/delivery-options.ts:61 — `ordersPausedUntil` has no `status: 'APPROVED'` filter, safe only because callers check « public » first — fix: comment stating the precondition (guarded by the P3 test above) — done: precondition written in the function's comment
- [x] P3 spec.md criterion 2 — « another shop's owner gets 403 » cannot happen (no request names a shop); the test proves a `storeId` field is refused with 400 — fix: reword to « another owner can only write their own shop (a `storeId` field is 400) » — done: criterion reworded
- [x] P3 tasks.md:7, `## Validation`, `## Result` — stale (the `[~]` merge line, the 02:25 verify, old counts) — fix: tick line 7 (develop merged, 294c5f2 in), point at the new verify, refresh counts — done: line 7 ticked, Validation and Result point at verify 2026-12-11T08-59-22-530Z with fresh counts
