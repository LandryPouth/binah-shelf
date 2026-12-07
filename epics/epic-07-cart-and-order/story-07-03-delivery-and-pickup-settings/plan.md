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
| 1 | zones saved in order | `apps/api/test/delivery-settings.e2e-spec.ts::owner saves zones, read back in order` |
| 2 | others refused | `apps/api/test/delivery-settings.e2e-spec.ts::other owner, reader, unapproved shop 403; no session 401` |
| 3 | validation | `apps/api/test/delivery-settings.e2e-spec.ts::fee, districts and zone count bounds` |
| 4 | pickup slots | `apps/api/src/shops/delivery-options.spec.ts::next three open half-days` |
| 5 | pause | `apps/api/test/delivery-settings.e2e-spec.ts::paused shop refuses cart puts`; `apps/web/__tests__/book-page.test.tsx::paused offer has no add button` |
| 6 | book page « Recevoir » | `apps/web/__tests__/book-page.test.tsx::Recevoir line and drawer` |
| 7 | boards | `apps/web/__tests__/seller-settings.test.tsx::delivery and pickup tabs`; `cdt` at 390 and 1440 px |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the rollback file in one transaction (`psql -1`): it drops `DeliveryZone`, `PickupHours`, the `Store` pause and note columns and their enums, and deletes the migration's `_prisma_migrations` row. Shops' delivery settings are lost. Orders keep their snapshot (07-04).
