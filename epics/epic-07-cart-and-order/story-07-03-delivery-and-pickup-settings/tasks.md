# Tasks — Story 07-03

## Status: in-progress

## Pre-Implementation

- [~] Story 07-01 landed on `develop`; otherwise stop — early start by orchestration decision (11/12/2026): everything not needing the cart is done; `apps/api/src/cart` and « Ajouter au panier » untouched; criterion 5's cart half (409 `SHOP_PAUSED`, no add button on a paused offer) after 07-01 lands and `develop` is merged (plan.md `## Decisions`)
- [x] Read this story's `spec.md` and `plan.md`, boards Vendeur-reglages, Vendeur-reglages-mobile, Livre, Livre-mobile
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing e2e: ownership, validation, pause; failing spec for the pickup slots
- [x] Migration and rollback file; `shops` delivery service, routes and `shops/public` `deliveryOptions`; shared rules and their spec
- [~] Book page offer `handover`; cart `SHOP_PAUSED`; OpenAPI regenerated — handover and OpenAPI done; cart `SHOP_PAUSED` waits for 07-01
- [x] `/seller/settings` tabs « Livraison » and « Retrait & horaires »; the book page's « Recevoir » row and drawer; French copy

## Validation

- [x] Commands of `plan.md` green, via `heavy` — `ai-flow verify` 11/12 01:23 (typecheck, test, lint, lint:deps ok; Coverage: evidence)
- [ ] `cdt` at 390 px and 1440 px, as seller then reader, with existing test accounts — not run: the dev-server start was refused by the session's permission classifier; the dev DB has no seller test account yet (only `test.reader@binah.local`)

## Human to-do

## Result

Early start (07-01 not landed): API, migration, `/seller/settings` and the book page's « Recevoir » are built; the cart half of criterion 5 is pending (see Pre-Implementation).

- API: `shops` owns `DeliveryZone`, `PickupHours` and the `Store` pickup note and pause (`delivery-settings.service.ts`, `delivery-rules.ts`, `delivery-options.ts`); `GET`/`PUT /v1/seller/delivery{,/zones,/pickup,/pause}` (`seller/delivery.controller.ts`, `@Roles('SELLER','ADMIN')`, `ownApprovedShop` in each write's transaction); `shops/public` exports `deliveryOptions` (zones, pickup with its next 3 half-day slots, paused) and `offerHandovers`, read by the book page through the catalog seam.
- Web: `/seller/settings` (tabs « Livraison », « Retrait & horaires »; zone, pickup and pause editors in the one Overlay; shadcn Selects for dates and hours); the book page's « Recevoir » line and drawer, and « Commandes en pause jusqu’au … ».
- Tests: `apps/api/src/shops/delivery-rules.spec.ts` (5), `packages/shared/src/delivery.test.ts` (2), `apps/api/test/delivery-settings.e2e-spec.ts` (5, green), `apps/api/test/migrations/delivery-settings.e2e-spec.ts` (1, green: CHECKs, rollback, re-apply), `apps/web/__tests__/seller-settings.test.tsx` (11), `apps/web/__tests__/book-page.test.tsx` (+2, 31 green).
- Verify: `ai-flow verify` passed 11/12 01:23 (4 commands; Coverage rung: evidence, no coverage report). `test/books.e2e-spec.ts` now expects the offer's `handover` (pickup only, open).
- Checks: `pnpm lint` (oxlint, check-tokens, check-messages, check-native-elements, api-check) and `pnpm lint:deps` green; web and API `tsc --noEmit` clean.
- Browser (`cdt`): not run in this pass — starting the dev servers was refused by the session's permission classifier; to do before review (seller account on `binah`, then reader, 390 and 1440 px).

### Rollback Notes

Revert the story's commits, then run `apps/api/prisma/rollbacks/20261210231000_delivery_settings.down.sql` in one transaction (`psql -1 -f …`) on the database: it drops `DeliveryZone`, `PickupHours`, the `Store` columns `pickupNote`, `ordersPausedFrom`, `ordersPausedUntil`, `ordersPausedNote` with their CHECKs, the enums `DeliveryCarrier` and `DeliveryDelay`, and deletes the migration's `_prisma_migrations` row. Shops' delivery settings are lost; nothing else changes (proved by `apps/api/test/migrations/delivery-settings.e2e-spec.ts`). Applied on `binah` (dev) only.
