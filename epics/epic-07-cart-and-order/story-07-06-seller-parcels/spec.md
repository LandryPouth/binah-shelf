# Story 07-06 — Vos colis

## User Value

A paid order reaches its shop. On « Colis », the owner sees what to accept and what to prepare, the most urgent first, and accepts an order in one tap. The parcel count in the seller navigation is real. Epic 08's payment only has to call one function to put an order in front of its shop.

**Must land first:** stories 07-01 and 07-04 (the order's mode and the buyer's district). Not 07-05.

## Requirements

- Migration: `Order.paidAt?`, `Order.acceptBy?`, `Order.acceptedAt?`, `Order.commissionRateBps?` (copied at payment, rule A2), CHECK `commissionRateBps` 0–10 000.
- `orders/public` exports `markPaid(orderId, now)` for epic 08: in one transaction, `StockHolds.convertToSale` on each of the order's holds, then `PENDING_PAYMENT → PAID` through 07-01's `transition`, `paidAt = now`, `acceptBy = now + ORDER_ACCEPT_HOURS` (default 2), `commissionRateBps` from `COMMISSION_RATE_BPS` (default 1 000 = 10 %, rule A1). Idempotent: twice → one sale per hold, one history row. A hold no longer convertible (`EXPIRED`, `RELEASED`) → `{ ok: false, reason }` and nothing changes (epic 08 handles the late payment, §6.3).
- Dev script `pnpm --filter api run order:mark-paid -- <ref>` calling `markPaid`, refused when `NODE_ENV=production` (like `stock:hold`). It is the only way an order becomes paid before epic 08. It is never an HTTP route: rule A4, a payment is confirmed only by the provider.
- Seller API (`@Roles` seller, `ownApprovedShop`, every query keyed on the seller's own shop):
  - `GET /v1/seller/orders` → the shop's orders from `PAID` on, grouped by lane: « À accepter » (`PAID`, by `acceptBy`), « À préparer » (`ACCEPTED`, by the handover's date), plus counts; each with ref, item count, titles, the buyer's first name and initial and district (« Joël T., Nlongkak »), total, mode label, due text;
  - `POST /v1/seller/orders/{ref}/accept` → `PAID → ACCEPTED`, `acceptedAt`, a history row with the seller as actor; idempotent; another status → 409 `ORDER_NOT_ACCEPTABLE`;
  - `GET /v1/seller/orders/count` → `{ toAccept, toPrepare }` for the navigation.
  - `PENDING_PAYMENT`, `PAYMENT_EXPIRED` and `CANCELLED` orders are never visible to the shop.
- `/seller/orders` (boards Vendeur-colis, Vendeur-colis-mobile), replacing the placeholder: the date, « Vos colis », the sentence « 1 commande à accepter, 2 à préparer. Le plus urgent en haut. », the lanes « À accepter · réponse sous 2 h » and « À préparer », one row per order (quantity badge, titles, « Joël T., Nlongkak · BNH-2711-0501 · 9 000 F », mode « Livraison boutique · demain », the due text « Il reste 1 h 40 » in the accent when under 2 h, the action « Accepter » or « Préparer » → story 07-07's page). The lanes « En route » and « Remis cette semaine » are not shown (epic 09).
- Navigation: `PARCELS_TO_PREPARE` in `seller-navigation.tsx` becomes `toAccept + toPrepare`.
- The shop sees an order only once paid, and before epic 08 « paid » comes only from `markPaid` through the dev script. The commission rate is copied at that moment. *(décidé par le propriétaire le 07/12/2026)*
- « réponse sous 2 h » is a countdown shown to the seller. Nothing cancels or refunds an order automatically after it until refunds exist (epics 08/09). *(décidé par le propriétaire le 07/12/2026)*

## Acceptance Criteria

- [ ] Given a `PENDING_PAYMENT` order with 2 active holds, when `markPaid` is called twice, then the order is `PAID` once with `paidAt`, `acceptBy` 2 h later and `commissionRateBps` 1 000, each copy's quantity and held count dropped once, and one `SALE` movement per hold.
- [ ] Given an order whose holds expired, when `markPaid` is called, then it answers `{ ok: false, reason: 'EXPIRED' }` and the order and stock are unchanged.
- [ ] Given `NODE_ENV=production`, when `order:mark-paid` runs, then it refuses and nothing changes.
- [ ] Given Page 237 with one paid, one accepted, one pending and one expired order, when its owner calls `GET /v1/seller/orders`, then they get the paid one under « À accepter » and the accepted one under « À préparer », never the other two.
- [ ] Given another shop's owner or a reader, when they call `GET /v1/seller/orders` or accept Page 237's order, then they never see it and get 404 / 403; the order is unchanged.
- [ ] Given a paid order, when its owner taps « Accepter » twice, then it moves to « À préparer » once with a history row naming the seller.
- [ ] Given 1 order to accept and 2 to prepare, when any seller page renders, then the « Colis » count reads 3 at both widths.
- [ ] Given `/seller/orders` at 390 px and 1440 px, when rendered, then it matches boards Vendeur-colis and Vendeur-colis-mobile without the « En route » and « Remis » lanes.

## Edge Cases

- The buyer's full name, phone and address are not in this list (first name, initial and district only); they appear on the parcel's page (07-07), still only for the order's shop.
- A shop suspended after payment (03-01): `ownApprovedShop` refuses its owner, so its paid orders wait unseen. Epic 10's support decides what happens to them.
- `markPaid` and the reader's cancel (07-05) at the same time: both lock the order row first (`SELECT … FOR UPDATE`); one wins, the other sees the new status (`ORDER_NOT_CANCELLABLE` or `{ ok: false }`).

## UX

Boards: Vendeur-colis, Vendeur-colis-mobile. Rows, not cards; shadcn `Button`; the due text from `packages/shared` (Africa/Douala).

## Out of Scope

Refusing an order, auto-cancel after the deadline, refunds (epics 08/09); « En route », « Remis », « Saisir le code » (epic 09); the parcel's page (07-07); notifications to the seller (WhatsApp, epic 09 or later).
