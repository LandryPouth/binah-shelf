# Story 08-03 — Les frais de service sur la commande

## User Value

MMGate takes a fee on every payment. The owner decided (decision 8) to add it to our 10 % as one global rate, paid by the reader at launch. Aïcha sees « Frais de service » in her cart and before « Payer », and pays exactly the total she saw. Page 237 receives its full book price and its delivery fee, and every « vous recevez » it reads is true. A rate that changes later never touches an order already placed.

**Must land first:** 08-02, with the end of its fixes. 08-11 shares only the texts, the error codes and the OpenAPI file with this story: whichever comes second merges them.

**Split on 30/12/2026:** changing the rates from the guichet (« Réglages ») is story [08-12](../story-08-12-adjust-rates/spec.md), right after this one. Until then the rates come from the API's env. The directory keeps its first name (branch and worktree).

## Requirements

- **Leaf module `pricing`** (`prisma` and `common` only; others use `pricing/public`), so that `cart`, `orders` and later `payments` read it without a cycle. `Pricing.current(db)` answers `{ commissionRateBps, providerFeeBps, buyerShareBps }`: here, `COMMISSION_RATE_BPS` (default 1 000, 0–3 000, step 50), `PROVIDER_FEE_BPS` (default 0, 0–1 500, step 10) and a reader's share of 10 000. A bad env value stops the API at start.
- **One calculation, in the API only** (`pricing/service-fees.ts`, whole francs, half up):
  - `serviceFees({ booksXaf, rates })`: `total = round(books × (commission + provider) / 10 000)`, `buyerFeeXaf = round(total × buyerShare / 10 000)`, `shopFeeXaf = total − buyerFeeXaf`. The odd franc is the reader's. Delivery is never in the base (rule A1);
  - `shopShareXaf(order) = books + delivery − shopFee`: the only « Pour vous »;
  - `refundedFees(order, refundedBefore, refundedNow)`: the part of each stored fee that goes with some books. With `part(fee, r) = round(fee × r / booksXaf)` (0 when `booksXaf` is 0), a refund gets `part(fee, before + now) − part(fee, before)`. Once every book is refunded, the parts sum to the stored fees. Used by 08-04 and 08-07, which never prorate by themselves.
- **The order keeps its rates and fees, from its creation**: `commissionRateBps`, `providerFeeBps`, `buyerShareBps`, `buyerFeeXaf`, `shopFeeXaf`, all NOT NULL **without a default** (a write that forgets one fails). They are read and computed inside the creation's transaction. CHECK: `totalXaf = booksXaf + deliveryFeeXaf + buyerFeeXaf`, no negative amount, `shopFeeXaf ≤ booksXaf`, each rate in its range. `markPaid` no longer writes nor answers a rate.
- **Orders that exist already** are filled by the migration, whatever their status: `commissionRateBps` kept, or 1 000 when null; `providerFeeBps = 0`, `buyerShareBps = 0`, `buyerFeeXaf = 0`, `shopFeeXaf = round(books × commissionRateBps / 10 000)`. Their total and the shop's share do not change, paid or not yet. No code has a « legacy order » case.
- **The total she saw is the total she pays.** `GET /v1/cart` and the cart inside `GET /v1/checkout` gain `serviceFeeXaf` and `totalBeforeDeliveryXaf` (books + fee). `POST /v1/orders` requires `serviceFeeXaf`, the fee shown. After the cart's own check (`CART_CHANGED`), another fee now is 409 `SERVICE_FEE_CHANGED` with `details.serviceFeeXaf`: nothing written, no copy held, the cart kept. A known idempotency key answers its order unchanged, before any check.
- `OrderDto` gains `serviceFeeXaf` (the reader's part). The shop's part never reaches a reader.
- **Reader's screens**: « Frais de service » with its explanation in the cart, the checkout and the order page; a zero fee shows no line. No text says that Binah Shelf adds no fee.
- **Shop's screens**: `SellerParcelMoneyDto` becomes `{ booksXaf, deliveryFeeXaf, shopFeeXaf, payoutXaf }`; the list of parcels and the new-order email give `payoutXaf`, never the reader's total. Texts for sellers carry no rate: while the reader's share is 100 % they say that the shop receives its whole price. The web's `COMMISSION_RATE_PERCENT`, `commissionXaf`, `orderCommissionXaf`, `sellerPayoutXaf` and the API's `commission.ts` go.

## Numbers

Checked by a script; the tests reuse them (`service-fees.spec.ts`). Rates in %, amounts in F.

| # | Books | Delivery | Commission + provider | Reader's share | Total fee | Reader's fee | Shop's fee | Reader pays | Shop receives |
|---|---|---|---|---|---|---|---|---|---|
| N1 | 13 000 | 1 000 | 10 + 3 | 100 | 1 690 | 1 690 | 0 | 15 690 | 14 000 |
| N2 | 13 000 | 1 000 | 10 + 3 | 50 | 1 690 | 845 | 845 | 14 845 | 13 155 |
| N3 | 13 000 | 1 000 | 10 + 3 | 0 | 1 690 | 0 | 1 690 | 14 000 | 12 310 |
| N4 | 13 005 | 1 000 | 10 + 3 | 50 | 1 691 | 846 | 845 | 14 851 | 13 160 |
| N5 | 100 | 0 | 10 + 3 | 50 | 13 | 7 | 6 | 107 | 94 |
| N6 | 315 | 0 | 10 + 3 | 100 | 41 | 41 | 0 | 356 | 315 |
| N7 | 500 | 2 000 | 10 + 3 | 100 | 65 | 65 | 0 | 2 565 | 2 500 |
| N8 | 13 000 | 1 000 | 10 + 0 | 100 | 1 300 | 1 300 | 0 | 15 300 | 14 000 |
| N9 | 13 000 | 1 000 | 0 + 0 | 100 | 0 | 0 | 0 | 14 000 | 14 000 |
| N10 | 0 | 1 000 | 10 + 3 | 100 | 0 | 0 | 0 | 1 000 | 1 000 |
| N11 | 100 000 000 | 50 000 | 30 + 15 | 100 | 45 000 000 | 45 000 000 | 0 | 145 050 000 | 100 050 000 |

Orders that exist already (backfill): books 11 800, delivery 2 000 → shop's fee 1 180, receives 12 620; 4 995 and 0 → 500, 4 495; 4 994 and 500 → 499, 4 995.

Refunds of some books (`refundedFees`):

| # | Order | Refunded books | Reader's fee back | Shop's fee back | Reader gets | Shop loses | Our fee drops by |
|---|---|---|---|---|---|---|---|
| R1 | N1 | 4 000 | 520 | 0 | 4 520 | 4 000 | 520 |
| R2 | N2 | 4 000 | 260 | 260 | 4 260 | 3 740 | 520 |
| R3 | N6 | 105, then 105, then 105 | 14, 13, 14 (= 41) | 0 | 119, 118, 119 | 105 each | 14, 13, 14 |
| R4 | 315 at 50 % (21 + 20) | 105, then 105, then 105 | 7, 7, 7 (= 21) | 7, 6, 7 (= 20) | 112 each | 98, 99, 98 | 14, 13, 14 |

After R2, the shop receives 9 000 + 1 000 − 585 = 9 415 F and we keep 1 170 F: together, the 10 585 F still held.

## Acceptance Criteria

- [x] 1. Given the tables above, When the three functions run, Then every line gives these amounts, `reader pays − shop receives = total fee`, and for any split of an order's books the refunded parts are never negative and sum to the stored fees.
- [x] 2. Given 10 % + 3 % and 100 %, When Aïcha orders 13 000 F of books delivered for 1 000 F, Then the order holds the three rates, `buyerFeeXaf` 1 690, `shopFeeXaf` 0, `totalXaf` 15 690, and paying it asks the simulated provider for 15 690.
- [x] 3. Given a reader's share of 50 % (a test double of `Pricing`), When the same order is placed, Then N2 is stored, she reads 845 F and 14 845 F, and the shop reads 13 155 F.
- [x] 4. Given an order placed, then other rates, When it is paid, read or listed, Then its rates, fees and total are those of its creation.
- [x] 5. Given she saw 1 690 F and the rates now give 1 430 F, When she taps « Payer », Then 409 `SERVICE_FEE_CHANGED` with 1 430, no order nor hold, her cart unchanged; the page says so and shows the new fee and total, and her next « Payer » places the order. Given the first call had made the order, When its key is sent again, Then the same order comes back.
- [x] 6. Given `serviceFeeXaf` missing, negative, or a body with `totalXaf`, When sent, Then 400 and nothing is written.
- [x] 7. Given orders of before this story (paid at 10 %, paid with no rate, awaiting payment, cancelled), When the migration runs, Then each has the values of the backfill, the same total and the same shop's share; and one awaiting payment can then be paid for its old total. Given no order has a reader's fee, When the rollback file runs, Then the old columns and CHECK are back and the migration applies again; Given one has, Then the rollback stops with a clear message and changes nothing.
- [x] 8. Given the reader's screens of plan.md, When rendered with N1, Then each shows « Frais de service 1 690 F » or « dont 1 690 F de frais » and a total that includes it; When the fee is 0, Then there is no such line; and the explanation opens by touch and by keyboard.
- [x] 9. Given the shop's list, parcel page and new-order email for N1 and N2, When read, Then they give 14 000 F and 13 155 F, never 15 690 F nor 14 845 F; the parcel shows « Frais de service à votre charge − 845 F » for N2 and no such line for N1.
- [x] 10. Given `fr.json` and `en.json`, When searched, Then no text denies a fee, no seller text gives a commission rate or takes one off a price, and the help says that the split is fixed at the order.
- [x] 11. Given a bad `COMMISSION_RATE_BPS` or `PROVIDER_FEE_BPS` (3 050, 1 025, 1 505, 15, « 10% »), When the API starts, Then it refuses and names the variable.
- [x] 12. Given the screens of plan.md at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then each shows what its line lists, with shadcn components only and no horizontal overflow.

## Edge Cases

- A price and the fee change together: `CART_CHANGED` comes first; the page reloads both.
- The split changed but the reader's fee is the same: her total is the one she saw, the order is placed with the rates of now.
- Lines no longer available in the cart: `booksXaf` leaves them out, so the fee too.
- Books at 0 F, or a rate of 0: no fee, no line, total = books + delivery.
- A page opened before the update sends no `serviceFeeXaf`: 400, « Payer » fails until the new web is promoted and she reloads. API and web are deployed one after the other: that window is accepted while payment is not open (plan.md, Rollback).

## UX

No board draws the fee line; plan.md, « Screens », lists each screen and its texts. Layout: the summaries of today. `Popover` (a `Tooltip` does not open by touch), `Button`, `GlassBar`.

## Out of Scope

- « Réglages », the rates' history, seller texts that follow another split: 08-12.
- Rates per shop or per period; a minimum fee; fees on delivery; invoices. Refunds themselves (08-07); the ledger (08-04).
