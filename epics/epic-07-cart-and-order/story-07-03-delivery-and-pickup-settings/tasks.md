# Tasks — Story 07-03

## Status: in-progress

## Pre-Implementation

- [x] Story 07-01 landed on `develop` — early start by orchestration decision (11/12/2026), 07-01's branch merged in (4ca9255) to finish criterion 5, then `develop` merged after 07-01 landed (05d5a1e, 294c5f2 included)
- [x] Read this story's `spec.md` and `plan.md`, boards Vendeur-reglages, Vendeur-reglages-mobile, Livre, Livre-mobile
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing e2e: ownership, validation, pause; failing spec for the pickup slots
- [x] Migration and rollback file; `shops` delivery service, routes and `shops/public` `deliveryOptions`; shared rules and their spec
- [x] Book page offer `handover`; cart `SHOP_PAUSED` (`cart.service.ts`, read through `CatalogCopiesService.pausedUntil` → `shops/public` `ordersPausedUntil`); no « Ajouter au panier » on a paused offer (`offer-row.tsx`); OpenAPI regenerated
- [x] `/seller/settings` tabs « Livraison » and « Retrait & horaires »; the book page's « Recevoir » row and drawer; French copy

## Validation

- [x] Commands of `plan.md` green, via `heavy` under the test-DB `flock` — `ai-flow verify` 11/12 09:59 on 5154d87, after `develop` merged in (05d5a1e) and the review round 2 fixes (typecheck, test, lint, lint:deps ok; Coverage: evidence; 6/7 criteria ticked, criterion 7 is the orchestrator's browser check)
- [ ] `cdt` at 390 px and 1440 px, as seller then reader, with existing test accounts — not run (2nd attempt 11/12 refused too): the dev DB has no seller test account (only `test.reader@binah.local`, `test.reader.0701@binah.local`); making one needs a role change to SELLER and a shop's owner set in the dev DB, which the session's permission classifier refused, with the dev servers' start. Run by the orchestrator instead (see `## Result`).

## Human to-do

- [ ] (before: deploy) Ne pas déployer develop en production entre la fusion de 07-03 et celle de 07-04 : la commande (`POST /v1/orders`) ne lit pas encore la pause des commandes, 07-04 critère 7 l'ajoute.

## Result

Early start (07-01 not landed), then 07-01's branch merged in (4ca9255): API, migration, `/seller/settings`, the book page's « Recevoir », and the pause in the cart (409 `SHOP_PAUSED`, no « Ajouter au panier » on a paused offer) are built. Criterion 7's browser check is run by the orchestrator.

- API: `shops` owns `DeliveryZone`, `PickupHours` and the `Store` pickup note and pause (`delivery-settings.service.ts`, `delivery-rules.ts`, `delivery-options.ts`); `GET`/`PUT /v1/seller/delivery{,/zones,/pickup,/pause}` (`seller/delivery.controller.ts`, `@Roles('SELLER','ADMIN')`, `ownApprovedShop` in each write's transaction); `shops/public` exports `deliveryOptions` (zones, pickup with its next 3 half-day slots, paused) and `offerHandovers`, read by the book page through the catalog seam.
- Web: `/seller/settings` (tabs « Livraison », « Retrait & horaires »; zone, pickup and pause editors in the one Overlay; shadcn Selects for dates and hours); the book page's « Recevoir » line and drawer, and « Commandes en pause jusqu’au … ».
- Cart pause: `CartService.put` refuses a copy whose shop is paused today with 409 `SHOP_PAUSED` (after `COPY_UNAVAILABLE` for a copy not public, so a shop not approved is never named; before the stock check; a line already in the cart included). The cart reads it through `CatalogCopiesService.pausedUntil` (rule `cart-boundaries`: `catalog/public` only), which re-exports `shops/public` `ordersPausedUntil` from the catalog seam. The book page hides « Ajouter au panier » on an offer with `handover.pausedUntil`.
- Tests: `apps/api/test/cart.e2e-spec.ts` (+1, 12 green after the develop merge; round 2 pins the check order: more than the stock while paused is `SHOP_PAUSED`, a paused shop PENDING or CHANGES_REQUESTED is `COPY_UNAVAILABLE`, both swaps of the order turn it red), `apps/web/__tests__/book-page.test.tsx` (+1, 32 green), `apps/api/src/shops/delivery-rules.spec.ts` (5), `packages/shared/src/delivery.test.ts` (2), `apps/api/test/delivery-settings.e2e-spec.ts` (5, green), `apps/api/test/migrations/delivery-settings.e2e-spec.ts` (1, green: CHECKs, rollback, re-apply), `apps/web/__tests__/seller-settings.test.tsx` (11), `apps/web/__tests__/book-page.test.tsx` (+2, 31 green).
- Verify: `ai-flow verify` passed 11/12 09:59 on 5154d87 (4 commands; Coverage rung: evidence, no coverage report; evidence `.coding-flow/runs/2026-12-11T08-59-22-530Z-verify.json`). Before it: 05:01 on the develop merge 05d5a1e (`2026-12-11T05-01-56-409Z`). `test/books.e2e-spec.ts` now expects the offer's `handover` (pickup only, open).
- Checks: `pnpm lint` (oxlint, check-tokens, check-messages, check-native-elements, api-check) and `pnpm lint:deps` green; web and API `tsc --noEmit` clean.
- Browser (`cdt`): not run — refused twice by the session's permission classifier (dev servers, and the seller test account it needs on `binah`); run by the orchestrator.

### Rollback Notes

Revert the story's commits, then run `apps/api/prisma/rollbacks/20261210231000_delivery_settings.down.sql` in one transaction (`psql -1 -f …`) on the database: it drops `DeliveryZone`, `PickupHours`, the `Store` columns `pickupNote`, `ordersPausedFrom`, `ordersPausedUntil`, `ordersPausedNote` with their CHECKs, the enums `DeliveryCarrier` and `DeliveryDelay`, and deletes the migration's `_prisma_migrations` row. Shops' delivery settings are lost; nothing else changes (proved by `apps/api/test/migrations/delivery-settings.e2e-spec.ts`). Applied on `binah` (dev) only.
