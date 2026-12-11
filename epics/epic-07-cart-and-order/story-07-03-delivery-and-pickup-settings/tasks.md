# Tasks — Story 07-03

## Status: in-progress

## Pre-Implementation

- [~] Story 07-01 landed on `develop`; otherwise stop — early start by orchestration decision (11/12/2026): everything not needing the cart is done; `apps/api/src/cart` and « Ajouter au panier » untouched; criterion 5's cart half (409 `SHOP_PAUSED`, no add button on a paused offer) after 07-01 lands and `develop` is merged (plan.md `## Decisions`). 11/12: 07-01's branch `story-07-01-add-to-cart-and-order` (@17a24df, still in review) merged here (4ca9255) by orchestration decision, to finish criterion 5; to merge again if 07-01 gets review commits
- [x] Read this story's `spec.md` and `plan.md`, boards Vendeur-reglages, Vendeur-reglages-mobile, Livre, Livre-mobile
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing e2e: ownership, validation, pause; failing spec for the pickup slots
- [x] Migration and rollback file; `shops` delivery service, routes and `shops/public` `deliveryOptions`; shared rules and their spec
- [x] Book page offer `handover`; cart `SHOP_PAUSED` (`cart.service.ts`, read through `CatalogCopiesService.pausedUntil` → `shops/public` `ordersPausedUntil`); no « Ajouter au panier » on a paused offer (`offer-row.tsx`); OpenAPI regenerated
- [x] `/seller/settings` tabs « Livraison » and « Retrait & horaires »; the book page's « Recevoir » row and drawer; French copy

## Validation

- [x] Commands of `plan.md` green, via `heavy` — `ai-flow verify` 11/12 02:25, after the 07-01 merge and `SHOP_PAUSED` (typecheck, test, lint, lint:deps ok; Coverage: evidence; 6/7 criteria ticked)
- [ ] `cdt` at 390 px and 1440 px, as seller then reader, with existing test accounts — not run (2nd attempt 11/12 refused too): the dev DB has no seller test account (only `test.reader@binah.local`, `test.reader.0701@binah.local`); making one needs a role change to SELLER and a shop's owner set in the dev DB, which the session's permission classifier refused, with the dev servers' start. See `## Human to-do`

## Human to-do

- [ ] Criterion 7 (and criterion 5 seen in a browser): allow a seller test account on the dev DB `binah` (e.g. `test.seller.0703@binah.local`, role `SELLER`, owner of a seed shop such as L’Escale) and the dev servers on ports other than 3000/4190 (API 8073, web 3073), then `cdt` at 390 and 1440 px: `/seller/settings` « Livraison » and « Retrait & horaires » against boards Vendeur-reglages and Vendeur-reglages-mobile; a book of that shop, « Recevoir » and its drawer; with a pause today, « Commandes en pause jusqu’au … » and no « Ajouter au panier ». A ready script that does it inside one `heavy` slot and stops the servers: `/tmp/claude-1000/s/493892321093/scratchpad/0703/check.sh` (scratch, may be cleared; screenshots land next to it).

## Result

Early start (07-01 not landed), then 07-01's branch merged in (4ca9255): API, migration, `/seller/settings`, the book page's « Recevoir », and the pause in the cart (409 `SHOP_PAUSED`, no « Ajouter au panier » on a paused offer) are built. Criterion 7's browser check is still to do (`## Human to-do`).

- API: `shops` owns `DeliveryZone`, `PickupHours` and the `Store` pickup note and pause (`delivery-settings.service.ts`, `delivery-rules.ts`, `delivery-options.ts`); `GET`/`PUT /v1/seller/delivery{,/zones,/pickup,/pause}` (`seller/delivery.controller.ts`, `@Roles('SELLER','ADMIN')`, `ownApprovedShop` in each write's transaction); `shops/public` exports `deliveryOptions` (zones, pickup with its next 3 half-day slots, paused) and `offerHandovers`, read by the book page through the catalog seam.
- Web: `/seller/settings` (tabs « Livraison », « Retrait & horaires »; zone, pickup and pause editors in the one Overlay; shadcn Selects for dates and hours); the book page's « Recevoir » line and drawer, and « Commandes en pause jusqu’au … ».
- Cart pause: `CartService.put` refuses a copy whose shop is paused today with 409 `SHOP_PAUSED` (after `COPY_UNAVAILABLE` for a copy not public, so a shop not approved is never named; before the stock check; a line already in the cart included). The cart reads it through `CatalogCopiesService.pausedUntil` (rule `cart-boundaries`: `catalog/public` only), which re-exports `shops/public` `ordersPausedUntil` from the catalog seam. The book page hides « Ajouter au panier » on an offer with `handover.pausedUntil`.
- Tests: `apps/api/test/cart.e2e-spec.ts` (+1, 9 green), `apps/web/__tests__/book-page.test.tsx` (+1, 32 green), `apps/api/src/shops/delivery-rules.spec.ts` (5), `packages/shared/src/delivery.test.ts` (2), `apps/api/test/delivery-settings.e2e-spec.ts` (5, green), `apps/api/test/migrations/delivery-settings.e2e-spec.ts` (1, green: CHECKs, rollback, re-apply), `apps/web/__tests__/seller-settings.test.tsx` (11), `apps/web/__tests__/book-page.test.tsx` (+2, 31 green).
- Verify: `ai-flow verify` passed 11/12 02:25 (4 commands; Coverage rung: evidence, no coverage report; evidence `.coding-flow/runs/2026-12-11T02-25-30-581Z-verify.json`). `test/books.e2e-spec.ts` now expects the offer's `handover` (pickup only, open).
- Checks: `pnpm lint` (oxlint, check-tokens, check-messages, check-native-elements, api-check) and `pnpm lint:deps` green; web and API `tsc --noEmit` clean.
- Browser (`cdt`): not run — refused twice by the session's permission classifier (dev servers, and the seller test account it needs on `binah`); in `## Human to-do`.

### Rollback Notes

Revert the story's commits, then run `apps/api/prisma/rollbacks/20261210231000_delivery_settings.down.sql` in one transaction (`psql -1 -f …`) on the database: it drops `DeliveryZone`, `PickupHours`, the `Store` columns `pickupNote`, `ordersPausedFrom`, `ordersPausedUntil`, `ordersPausedNote` with their CHECKs, the enums `DeliveryCarrier` and `DeliveryDelay`, and deletes the migration's `_prisma_migrations` row. Shops' delivery settings are lost; nothing else changes (proved by `apps/api/test/migrations/delivery-settings.e2e-spec.ts`). Applied on `binah` (dev) only.
