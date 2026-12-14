# Tasks — Story 10-03

## Status: in-progress

## Pre-Implementation

- [x] The owner confirmed decision 7 and the boundaries of `moderation`; story 10-01 landed on `develop`; otherwise stop
- [x] Read this story's `spec.md` and `plan.md`, boards Admin-guichet, Etats
- [x] Scout: every reader of `Store.status` (API and web) listed in `plan.md` with how it treats `SUSPENDED`

## Implementation

- [x] Failing e2e: public reads, seller writes, reinstate, refusals, idempotence, roles
- [x] Migration + rollback file; `suspendShop`, `reinstateShop`, `listShops`, `lastSuspension` in `shops/public`
- [x] `moderation` module, admin shop routes, DTOs; dependency-cruiser rules; `AUDIT_KINDS` (10-02, not landed: plain codes, see Decisions); OpenAPI regenerated
- [x] Guichet « Boutiques »: search, chips, rows, reason overlay, toast
- [x] Seller `SuspendedState`; French copy

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [ ] `cdt` at 390 px and 1440 px with the existing admin and seller test accounts

## Human to-do

## Result

Started from `origin/develop` 371778e6. Implemented on branch `story-10-03-suspend-a-shop` (implementer pass; review, evidence and unlock are not done).

- API: `SUSPENDED` status + `Store.suspendedAt` (migrations `20261214120000_store_suspended`, `20261214120100_store_suspended_phone`, with rollbacks and a migration test); `ShopSuspensionService` in `shops` (row lock, idempotent, one journal line `SHOP_SUSPENDED` / `SHOP_REINSTATED`); `moderation` module with `GET /v1/admin/shops`, `POST /v1/admin/shops/{id}/suspend|reinstate`; `GET /v1/seller/store/suspension`; error codes `SHOP_NOT_FOUND`, `SHOP_NOT_SUSPENDABLE`, `NOT_SUSPENDED`; `SHOP_SUSPENSION_RULES` in packages/shared; dependency-cruiser `moderation-boundaries`, `moderation-public-only`.
- Readers taught SUSPENDED: `forgetOwner`, PHONE_IN_USE (submission, approval), `shopWhatsApp`, storefront PATCH (403), onboarding, `/seller`.
- Web: « Toutes les boutiques » under the queue of `/admin?kind=shops`; `SuspendedState` on `/seller`; `AlertOverlay` body slot; fr/en messages; `/help#contact` anchor.
- Tests: `apps/api/test/shop-suspension.e2e-spec.ts` (12), `apps/api/test/migrations/store-suspended.e2e-spec.ts` (2), `apps/api/test/order-contact.e2e-spec.ts` (+1), `src/shops/shop-suspension.service.spec.ts`, `shop-rules.spec.ts` (+1), `apps/web/__tests__/admin-shops.test.tsx` (5), `seller-suspended.test.tsx` (3), `packages/ui/.../alert-overlay.test.tsx` (+1).
- Browser check (`binah-serve` on `binah23_browser`, one cdt tab, test admin and test seller 07-03): 1440 px fr: « Toutes les boutiques » under the queue, 4 columns, no overflow; search « escale », dialog « Suspendre L’Escale ? » with Raison, empty reason refused « Écrivez au moins 5 caractères. », suspend → toast « L’Escale est suspendue. ». 390 px en: row « SUSPENDED SINCE 14 DEC | Reinstate », reinstate opens the drawer (`alert-drawer`), no overflow. Seller /fr/seller (390) and /en/seller (1440): « Boutique suspendue » / « Shop suspended », date, reason shown as written in French on both, « Nous contacter » → `/fr/help#contact`, « Contact us » → `/en/help#contact`. Admin reinstated at 1440 en: row back to APPROVED. Searched « escale » instead of the spec's « baob » (no shop of that name in the dev copy).

### Rollback Notes

Revert the merge, then run `apps/api/prisma/rollbacks/20261214120100_store_suspended_phone.down.sql` and then `20261214120000_store_suspended.down.sql` (each with `psql -v ON_ERROR_STOP=1 -1 -f`). Suspended shops go back to APPROVED (public at once): list them first, as the file says.
