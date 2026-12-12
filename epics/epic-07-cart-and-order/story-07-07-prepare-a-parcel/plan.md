# Plan — Story 07-07

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a migration (`OrderItem.pickedAt`, `Order.readyAt`) and its rollback file;
- `apps/api/src/orders/{seller-parcel.controller,seller-parcel.service,seller-parcel.dto}.ts`;
- `packages/shared/src/money.ts` (+ `money.test.ts`): `orderCommissionXaf(booksXaf, rateBps)`, `sellerPayoutXaf(order)`;
- `apps/api/test/seller-parcel.e2e-spec.ts`;
- `apps/web/app/(seller)/seller/orders/[ref]/page.tsx`, `apps/web/components/seller/parcel/*`;
- `apps/web/__tests__/seller-parcel.test.tsx`, `apps/web/messages/fr.json` (`parcel`);
- regenerated OpenAPI files.

Search anchors: 07-06's seller routes and `transition`, `sellerRef` on `Listing` (« Votre référence », never shown to a reader), `formatXaf`.

Execution mode: `STANDARD` (a small migration and one transition, on 07-06's guarded routes). Scout pre-step: `no`.

Avoid: epic 09's statuses and the code; any ledger write.

Validation focus: the shop sees its own parcel only; ready only when every item is picked; the commission figure from the order's copied rate.

## Decisions

- **The checklist is saved per item**, not kept in the browser: a seller switching from the counter's computer to their phone keeps their progress.
- **« Pour vous, après la remise » is a display**, computed from the order's snapshot and rate; the ledger and payout are epic 08's (rule A5).
- **The buyer's phone is shown masked, dialled in full**, as on the board: the shop needs to call, and the masked text limits shoulder-reading at the counter.
- **The commission is computed in the API** (review round 1): `GET …/{ref}` returns `commissionXaf` and `payoutXaf` next to `commissionRateBps`, both null when the rate is. The API's build cannot load `@binah/shared` at run time, so `apps/api/src/orders/commission.ts` copies `orderCommissionXaf` / `sellerPayoutXaf` and `commission.spec.ts` checks both give the same amounts on the same cases (the pattern of `order-ref.spec.ts`). The page only displays them. Epic 08's ledger reuses the API copy. `commissionXaf(booksXaf, percent)` in shared stays for the listing form.
- **One contact rule, `contactOpen(status)`** (`apps/api/src/orders/contact.ts`): true for `ACCEPTED` and `READY_FOR_HANDOVER`. The parcel returns `phone: null` otherwise (owner's decision of 12/12/2026). Story 11-08 reads the same function for the reader's WhatsApp link and adds the prefilled message to `wa.me`; epic 09 adds its later statuses there.
- **The shelf note is read through `listings/public`** (`shelfRefsOf(db, storeId, listingIds)`), scoped to the shop's own copies, so an order line pointing at another shop's copy never shows its note.
- **« 4e commande chez vous »** counts this buyer's orders at this shop with `paidAt` set, created up to this one: a later order does not change an older parcel's number.
- **« 4e commande » keeps counting an order paid then refused or refunded** (review round 1): the spec says « paid orders », and epic 07 has no refusal or refund after payment. Epics 08/09, which add them, decide whether such an order still counts (filter on status in `SellerParcelService.dto()`).
- **Ticking is refused outside `ACCEPTED`** (409 `PARCEL_NOT_IN_PREPARATION`), « Colis prêt » included on a `PAID` order; once ready, the ticks are frozen. Writes lock the order row (`FOR UPDATE`, as « Accepter »), so a tick never races « Colis prêt ». An item id that is not a UUID is 404 `ORDER_ITEM_NOT_FOUND`, as the cart treats a bad listing id.
- **Migration renamed `20261212230000_parcel_picking`**: the dev database already holds 12-05's `20261212220000_translation_guardrails` and 12-08's `20261212210000_order_handover_facts` (not yet on develop); the later timestamp keeps the order whichever lands first. Applied to dev with `migrate deploy` (never `reset`).
- **New error codes and story 12-02**: 12-02 adds a registry of the codes `new ApiError(` raises. Whichever of 07-07 and 12-02 lands second adds `ITEMS_NOT_PICKED`, `PARCEL_NOT_IN_PREPARATION` and `ORDER_ITEM_NOT_FOUND` to it.

## Test Plan

- TDD: commission spec (rounding), e2e for ownership, picking, ready.
- Web Vitest: checklist progress, ready enabled at all picked, money block, masked phone.
- Browser: `cdt` as an existing seller test account, at 390 and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | ready after all picked | `apps/api/test/seller-parcel.e2e-spec.ts::ready refused until every item is picked, then once` |
| 2 | other shop, reader, wrong status | `apps/api/test/seller-parcel.e2e-spec.ts::another shop or a reader; not accepted` |
| 3 | money block | `apps/api/src/orders/commission.spec.ts::gives the same amounts as packages/shared on every case`; `apps/api/test/seller-parcel.e2e-spec.ts::nth order at this shop, the phone only once accepted, the shelf location and the money`; `packages/shared/src/money.test.ts::takes the order's rate in basis points: 11 800 F at 1 000 bps gives 1 180 F, the shop gets 12 620 F with a 2 000 F fee`; `apps/web/__tests__/seller-parcel.test.tsx::money block: books, delivery, commission at the copied rate, « Pour vous »` |
| 4 | buyer block | `apps/api/test/seller-parcel.e2e-spec.ts::nth order at this shop, the phone only once accepted, the shelf location and the money`; `apps/api/test/seller-parcel.e2e-spec.ts::a delivery order: the district, address and landmark, the delay as its label`; `apps/web/__tests__/seller-parcel.test.tsx::masked phone, full tel: link and WhatsApp; no phone before acceptance` |
| 5 | boards | `cdt` at 390 and 1440 px — not run: no existing seller test account with a known password (see tasks.md) |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the rollback file (`psql -1`): drops `pickedAt` and `readyAt`, deletes its `_prisma_migrations` row. Orders already `READY_FOR_HANDOVER` keep their status.

## Review findings

### Round 1 — PASS (security / spec, fresh reviewer) — 0 P1, P3 only

- [x] P3 apps/api/src/orders/seller-parcel.dto.ts SellerParcelMoneyDto — API returns only `commissionRateBps`, not the commission and « Pour vous » the spec names — fix: compute `commissionXaf` and `payoutXaf` in the API (load `@binah/shared` or a tested copy of `orderCommissionXaf` on the same cases), page reads them
- [x] P3 seller-parcel.service.ts dto() `nthOrder` — counts every paid order whatever its later status — fix: one line in `## Decisions` for epic 08/09 (refused/refunded)
- [x] P3 apps/api/test/seller-parcel.e2e-spec.ts "nth order" — `paidAt` filter untested (unpaid order created after the target) — fix: create the unpaid order before the target
- [x] P3 seller-parcel.e2e-spec.ts — no delivery order covered — fix: add one delivery order (district, addressLine, landmark, handoverLabel = delayLabel)
- [x] P3 seller-parcel.e2e-spec.ts — pickup order: assert addressLine and landmark are null too
