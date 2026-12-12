# Tasks — Story 07-06

## Status: in-progress

## Pre-Implementation

- [x] Stories 07-01 and 07-04 landed on `develop`; otherwise stop
- [x] Read this story's `spec.md` and `plan.md`, boards Vendeur-colis, Vendeur-colis-mobile
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing e2e: `markPaid` (twice, expired, with a parallel payment; a parallel cancel is 07-05's, its lock order noted in plan.md), seller lanes, other shop, accept; failing script guard spec
- [x] Migration and rollback file; `StockHolds.convertToSaleIn`; `markPaid` in `orders/public`; `order:mark-paid` script
- [x] Seller routes (list, accept, count); OpenAPI regenerated
- [x] `/seller/orders` from the boards; live « Colis » count; French copy

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [x] `cdt` at 390 px and 1440 px as an existing seller test account, after `order:mark-paid` — 12/12, new isolated page, API 8176 + `next dev --webpack` 3176 from this worktree on the dev database `binah` (migration applied there), started and stopped in one `heavy`. Three pickup orders at L’Escale (BNH-1212-0007/0008/0009, placed through the API by test.seller.0703, the only signed-in test account), marked paid with `order:mark-paid`, 0007 accepted via the API.
  - fr 1440 px: « SAMEDI 12 DÉCEMBRE », « Vos colis », « 2 commandes à accepter, 1 à préparer. Le plus urgent en haut. », lanes « À accepter 2 · réponse sous 2 h » (0008 then 0009, « Il reste 1 h 59 » in the accent #1A4F86, « Il reste 2 h 00 » muted) and « À préparer 1 » (« Préparer » → `/fr/seller/orders/BNH-1212-0007`); rows `110px 670px 200px 180px`; « Colis 3 » in the bar; no horizontal scroll.
  - « Accepter » clicked on 0008 in the browser: toast « … acceptée », the page reads « 1 commande à accepter, 2 à préparer. », « Colis » still 3.
  - fr 390 px: rows 2 columns (`70px 262px`), mode and countdown under the title, the button full width at the right, tab bar « Colis 3 »; `scrollWidth` 390. First pass: the countdown wrapped inside « 9 h – 12 h » → it now has its own line.
  - en 390 and 1440 px: « Your parcels », « 1 order to accept, 2 to prepare. Most urgent first. », « To accept 1 · answer within 2 h », « 1 h 58 left », « Accept » / « Prepare », « 8,000 F ». No console error, no API error.

## Human to-do

- [ ] (before: deploy) Apply migration `20261212160000_seller_parcels` on production (`prisma migrate deploy`); rollback: `prisma/rollbacks/20261212160000_seller_parcels.down.sql` (refuses while an order has `paidAt`, unless `SET LOCAL binah.confirm_payment_facts_loss = 'yes'`).
- [ ] (before: deploy) Only if the defaults do not suit: set `ORDER_ACCEPT_HOURS` (1–48, default 2) and `COMMISSION_RATE_BPS` (0–10000, default 1000 = 10 %) in the API's environment; the API refuses to start on a bad value.

## Result

- API: `OrderPayments.markPaid` (orders/public) converts every hold of a `PENDING_PAYMENT` order to a sale and moves it to `PAID` in one transaction, with `paidAt`, `acceptBy` (+`ORDER_ACCEPT_HOURS`) and the commission rate frozen; twice = the stored payment; a hold expired or released = nothing changes. Dev script `pnpm --filter api run order:mark-paid -- BNH-…`, refused under `NODE_ENV=production`. No HTTP route marks an order paid.
- `GET /v1/seller/orders`, `GET /v1/seller/orders/count`, `POST /v1/seller/orders/{ref}/accept` (`@Roles('SELLER')`, approved own shop only; another shop's order = 404; accept idempotent, history row via `transition`).
- Migration `20261212160000_seller_parcels` (4 nullable columns, rate CHECK) + rollback with confirmation guard + migration e2e.
- Web: `/seller/orders` « Vos colis » from the boards (lanes « À accepter · réponse sous 2 h » and « À préparer », countdown in the accent under 2 h, « Accepter » / « Préparer »), fr and en; the « Colis » count is live (layout reads `toAccept + toPrepare`).
- Tests: `mark-paid.e2e-spec.ts`, `seller-orders.e2e-spec.ts`, `migrations/seller-parcels.e2e-spec.ts`, `payment.config.spec.ts`, `scripts/mark-paid.spec.ts`, `seller-orders.spec.ts`, shared `parcels.test.ts`, web `seller-parcels.test.tsx`; `role-gate.test.tsx` now awaits the async seller layout and checks the count.

### Rollback Notes

- Code: revert the story's commits. Database: `apps/api/prisma/rollbacks/20261212160000_seller_parcels.down.sql` drops the rate CHECK and the 4 columns and deletes the migration row; it refuses while any order has `paidAt` (payment facts would be lost) unless `SET LOCAL binah.confirm_payment_facts_loss = 'yes'` in the same transaction. Orders keep their status (`PAID`, `ACCEPTED`); tested in `test/migrations/seller-parcels.e2e-spec.ts`.
