# Tasks — Story 07-07

## Status: done

## Pre-Implementation

- [x] Story 07-06 landed on `develop`; otherwise stop
- [x] Read this story's `spec.md` and `plan.md`, boards Vendeur-commande, Vendeur-commande-mobile

## Implementation

- [x] Failing commission spec; failing e2e: ownership, picking, ready
- [x] Migration and rollback file; parcel routes; OpenAPI regenerated
- [x] `/seller/orders/[ref]` from the boards (steps, checklist, buyer, money); French copy

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [ ] `cdt` at 390 px and 1440 px as an existing seller test account

## Human to-do

- [ ] (before: deploy) `prisma migrate deploy` applies `20261212230000_parcel_picking` (`OrderItem.pickedAt`, `Order.readyAt`); rollback: `apps/api/prisma/rollbacks/20261212230000_parcel_picking.down.sql` with `psql -1`.
- [ ] (before: close) the `cdt` check at 390 and 1440 px needs an existing seller test account whose password is known; none was findable outside the repo.

## Result

In progress — implementation done, review and verify not yet run.

- Shared: `orderCommissionXaf`, `sellerPayoutXaf` (`packages/shared/src/money.ts`), 11 tests green.
- API: `GET /v1/seller/orders/{ref}`, `PUT …/items/{itemId}/picked`, `POST …/ready` (`seller-parcel.service.ts`, routes on `seller-orders.controller.ts`), `contactOpen`, `listings/public` `shelfRefsOf`; migration `20261212230000_parcel_picking` + rollback + its test; OpenAPI and client regenerated.
- Web: `/seller/orders/[ref]` (`components/seller/parcel/parcel-view.tsx`, `lib/seller-parcel{,-server}.ts`), messages `sellerParcel` fr and en.
- Targeted runs: `test/seller-parcel.e2e-spec.ts` 4/4, `test/migrations/parcel-picking.e2e-spec.ts` 1/1, `src/orders/contact.spec.ts` 1/1, `money.test.ts` 11/11, `__tests__/seller-parcel.test.tsx` 5/5 (with 07-06's `seller-parcels.test.tsx`, 12/12); typecheck api, web, shared clean; `lint:deps`, `check-messages`, `check-native-elements`, `check-tokens`, `api-check` clean; oxlint clean on the changed files.
- Not run: the full suites and `ai-flow verify` (at the story's close); the browser check (see Human to-do).

### Rollback Notes
