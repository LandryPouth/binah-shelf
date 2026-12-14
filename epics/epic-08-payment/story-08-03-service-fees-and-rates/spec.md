# Story 08-03 — Frais de service et taux réglables

## User Value

MMGate takes a fee on every payment. The owner decided (decision 8) to add it to our 10 % as one global rate, and that at launch the reader pays all of it as a visible line « Frais de service ». The reader sees the exact total before paying; the shop receives its full book price and delivery fee. The owner can change the commission, the provider fee rate and the reader's share from « Réglages » in the guichet, with a reason; a change never touches an existing order. This story absorbs 10-06 (the commission rate).

**Must land first:** 08-01 (the order total is what is collected); 10-01 (guichet tabs, landed).

## Requirements

- `PricingSetting` (append-only history, in `payments`): `commissionRateBps` (0–3 000, step 50; 1 000 at launch), `providerFeeBps` (0–1 500, step 10; set from the real fees after the test plan, `PROVIDER_FEE_BPS` env as the initial row), `buyerShareBps` (0–10 000, step 500; **10 000 at launch**), `reason` (10–300), `createdById`, `createdAt`. CHECK constraints in the database.
- One shared function `serviceFees({ booksXaf, rates })` in `packages/shared` and its API twin (as `commission.ts`): `global = round(books × (commission + providerFee) / 10 000)` half up, `buyerFee = round(global × buyerShare / 10 000)`, `shopFee = global − buyerFee`. Delivery is never in the base (rule A1).
- At order creation (07-04's `checkout.service.ts`, through `payments/public` `currentPricing(tx)` read inside the transaction): `Order` gains `providerFeeBps`, `buyerShareBps`, `buyerFeeXaf`, `shopFeeXaf`; `commissionRateBps` is now copied **here** (rule A2 amended), no longer in `markPaid` (which keeps the value already on the order); `totalXaf = booksXaf + deliveryFeeXaf + buyerFeeXaf` (CHECK `Order_amounts` updated). The 15-min hold and the idempotency key are unchanged.
- Checkout, cart summary and order page show « Frais de service » with an info tip « Paiement Mobile Money et service Binah Shelf »; the seller's « Pour vous, après la remise » (07-07's `sellerPayoutXaf`) becomes `books + delivery − shopFee`.
- Admin « Réglages » (guichet tab, `@Roles('ADMIN')`): current values, an example on 10 000 F of books, history; « Modifier » opens an `AlertOverlay` with the three values and a reason → new row + journal line `PRICING_CHANGED` (before/after) in one transaction; an advisory lock orders two admins' changes; the same values → 409 `PRICING_UNCHANGED`.
- 10-06's folder points here (« absorbed by 08-03 »); its criteria are covered below.

## Acceptance Criteria

- [ ] Given rates 10 % + 3 % and reader share 100 %, When Aïcha checks out 13 000 F of books with 1 000 F delivery, Then her order has `buyerFeeXaf` 1 690, `shopFeeXaf` 0, `totalXaf` 15 690, and the checkout shows « Frais de service 1 690 F » before « Payer ».
- [ ] Given the reader share set to 50 %, When the next order is created, Then the reader pays half the global fee and the shop's « Pour vous » is reduced by the other half; an order created before the change keeps its own values.
- [ ] Given an order created before a rate change and paid after it, When `markPaid` runs, Then its rates and fees are the ones copied at creation.
- [ ] Given the owner, When he submits a value out of bounds, a bad step, a short reason or the same values, Then 400/409 and nothing changes; When he submits a valid change, Then one row and one `PRICING_CHANGED` line commit together.
- [ ] Given two admins changing at once, When both submit, Then both rows exist in order, and each journal line holds the right before value.
- [ ] Given a reader or a shop, When they call the settings routes, Then 403.
- [ ] Given the shared function and its API twin, When run on the same table of cases (0 books, rounding halves, 100 % and 0 % share), Then they agree.
- [ ] Given « Réglages » and the checkout fee line at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then they match boards Admin-guichet and Checkout with shadcn components only.

## Edge Cases

- Books at 0 F (a gift copy): fees are 0.
- An order created in the old schema (before this story): `buyerFeeXaf = 0`, `shopFeeXaf` computed from its `commissionRateBps` at release, so its shop share is unchanged.
- The rate changes while a reader is on the checkout page: the server's rate at creation wins; the page re-reads the total and shows the new line before « Payer » (409 `PRICING_CHANGED_RETRY` if the client sent a stale total).

## UX

Boards Checkout(-mobile) (fee line), Admin-guichet (« Réglages »). `Tooltip`/`Popover` for the info tip, `AlertOverlay` for the change.

## Out of Scope

Per-shop or time-limited rates (no-go of epic 10); fees on delivery; invoices.
