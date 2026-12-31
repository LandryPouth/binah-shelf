# Plan — Story 08-03

## Implementation Context

Files, API (`apps/api`):
- new `src/pricing/{pricing.module,pricing.service,pricing.config,service-fees}.ts`, `public/index.ts`, `service-fees.spec.ts`, `pricing.config.spec.ts`;
- migration `<timestamp>_order_service_fees`, `prisma/rollbacks/<same>.down.sql`, `prisma/schema.prisma` (`Order` and its comments), `prisma/seed-demo.ts` (its own order write);
- `src/cart/{cart.service,cart.dto,cart.module}.ts`;
- `src/orders/{orders.service,orders.dto,checkout.dto,orders.controller,orders.module,mark-paid,payment.config,new-order-mail,seller-orders.service,seller-orders.dto,seller-parcel.service,seller-parcel.dto}.ts`; delete `commission.ts` and `commission.spec.ts`; `scripts/mark-paid.spec.ts`;
- `src/common/errors/error-codes.ts`, `src/common/config/env.ts`, `.env.example`, `vitest.config.e2e.ts` (`PROVIDER_FEE_BPS: '300'`); `openapi.json` regenerated.

Shared and web:
- `packages/shared/src/{money,index,errors}.ts`, `money.test.ts`; `packages/openapi-client` regenerated; `.dependency-cruiser.cjs`;
- `apps/web/components/{cart/cart-view,cart/order-view,checkout/checkout-view,seller/parcel/parcel-view,seller/parcels/parcels,seller/listing-preview,sell/sell-page,stores/stores-list,home/seller-call,help/help-page}.tsx`, new `components/orders/service-fee-line.tsx`, `lib/{checkout,seller-listings}.ts`, `app/[locale]/(reader)/sell/page.tsx`, `messages/{fr,en}.json`.

Tests that write orders or read totals: `test/{orders,checkout,cart,reader-orders,seller-orders,seller-parcel,mark-paid,new-order-email,payments,payments-orange,drafts,discover,connected-home,seed-demo}.e2e-spec.ts`, `test/fixtures/cart-world.ts` (its order body), new `test/service-fees.e2e-spec.ts` and `test/migrations/order-service-fees.e2e-spec.ts`; web `__tests__/{cart,checkout,orders,order-page-payment,seller-parcel,seller-parcels,seller-suspended,order-contact,listing-form,sell,stores,home,help-page}.test.tsx`.

Search anchors: `orderCommissionXaf`, `sellerPayoutXaf`, `COMMISSION_RATE`, `commissionXaf`, `commissionRateBps`, `cartKeyOf`, `CART_CHANGED`, `Order_amounts`, `checkout.terms`.

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: recomputing an existing order; a default on the new columns; a second copy of the calculation (web or shared); a rate in a seller text; touching `payments` (it already asks for `order.totalXaf`).

## Review findings, settled

The review: 30/12/2026, before any code. « 12 » = story 08-12.

| Finding | Decision | Where |
|---|---|---|
| P0-1 checkout denies the fee | The sentence goes, fr and en; a test searches both catalogues | Screens; AC 10 |
| P1-1 seller and help texts false | No rate in any seller text; whole price said while the share is 100 %; made to follow the share in 12 | Screens; AC 10 |
| P1-2 seller's money does not add up | One line, `shopFeeXaf`, hidden at 0, **for old orders too** (refused: a separate commission line for them; the backfill makes them ordinary orders) | Requirements; AC 9 |
| P1-3 cycle | Leaf module `pricing`; epic Boundaries amended | Design |
| P1-4 old and unpaid orders | Backfill of every order, NOT NULL, no default | Requirements; AC 7 |
| P1-5 first row | No seeded row: an empty table means the env values, marked « Par défaut » | here (env), 12 (table) |
| P1-6 stale total | The fee shown is sent and compared; 409 `SERVICE_FEE_CHANGED` (named like `CART_CHANGED`) | Requirements; AC 5 |
| — « the page must not compute the total » | Refused in part: the page adds the delivery fee it displays to the API's `totalBeforeDeliveryXaf`. Books, delivery and fee are each compared at creation, so the sum cannot differ from what is charged. A total per zone would add an API answer for nothing | Boundaries |
| P1-7 two admins | The form names the row it was opened on; a stale one gets 409 | 12 |
| P1-8 what the provider rate is | Defined below, with the money it can cost | Decisions; 08-09 |
| P2-1 shops see the reader's total | List, page and email give « pour vous » | Requirements; AC 9 |
| P2-2 partial refunds | `refundedFees`, cumulative; its parts sum to the stored fees | Numbers; 08-04, 08-07 |
| P2-3 zero fee | No line | AC 8 |
| P2-4 cart and phone bar | In the screens, with their texts | Screens; AC 8 |
| P2-5 criterion not testable | Screens listed one by one | Screens; AC 12 |
| P2-6 10-06's criteria | All in 12 | 12 |
| P3 wrong file, popover, codes, docs | `orders.service.ts` creates the order; the rest taken. « Toute la livraison revient à la boutique » is not in the reader's explanation: it would be false with another split | Design; Screens |
| Function and its twin | Refused: the web computes no fee, so one function in the API, no twin | Requirements |
| Size | Split: 08-03 and 08-12 | index |

## Decisions

« Assumption (owner absent) » on 30/12/2026, except the first two.

- Owner: 10 % plus the provider's fees, all paid by the reader at launch, split adjustable (decision 8).
- Rates copied at creation, not at payment (rule A2 as amended on 14/12/2026).
- **What the provider rate is:** one percentage, on the books: the collection fee plus the payout fee of the dearer of MTN and Orange. What MMGate takes on the delivery part and on the service fee itself is ours. No minimum fee.
- **What that can cost us.** MMGate's fees are not known; with 2 % to collect and 1 % to pay out, **supposed**:
  - an ordinary order (N1): we show 1 690 F of fees, MMGate takes about 454 F, we keep about 1 236 F, not 1 300 F;
  - a tiny order with a large delivery loses a little: 500 F of books and 2 000 F of delivery, about 11 F; with 3 000 F of delivery, about 41 F. The loss starts when the books are worth less than about a third of the delivery;
  - an order refunded in full costs us MMGate's fees twice and earns nothing: about 471 F for N1 (314 F to collect, 157 F to send back).
- **Until the real fees are read** (real-money tests), `PROVIDER_FEE_BPS` is 0: the reader pays 10 % and MMGate's fees come out of it (N8: 1 300 F shown, about 446 F for MMGate). The human to-do sets it before opening.
- The odd franc is the reader's: at most 1 F an order.
- An order of before this story keeps its 10 % on the shop, even if it is paid after: neither its reader nor its shop is asked for another amount.
- « Pour vous » and not the reader's total on the shop's side: the shop would otherwise expect 15 690 F.
- Migration in one step, not expand then contract: nobody orders yet. The deploy has a window where « Payer » fails, accepted for that reason (Rollback).

While implementing (31/12), assumptions of the implementer:

- Migration `20261231120000_order_service_fees`, after 15-11's and 15-15's of other branches.
- The rollback file also refuses when a shop's kept `shopFeeXaf` differs from the old commission formula (a later split): the old code would pay that shop another share.
- `serviceFees` computes in `BigInt`: no float, exact on large amounts.
- Where spec and code differed, the code won: the checkout's terms sentence was already replaced by 13-03 and is kept (the « Screens » row `checkout.terms` is not applied).
- The legal terms (`legal.terms.sections.payment`) are not edited: changing them bumps what every account accepted, the owner's call (human to-do). The AC 10 search leaves `legal.` out.
- The AC 10 search also keeps two sentences that stay true: « aucune commission sur la livraison » (help, delivery) and the journal's label `COMMISSION_RATE_CHANGED` (08-12).
- The journal kind and `payments` are untouched: a payment already asks `order.totalXaf`, so its own-refusal and duplicate rules (08-01, 08-11) compare the new total.
- The e2e suite runs at 10 % + 3 %; expected totals of existing tests gained their fee (below), none was set to a rate of 0 to keep an old total.

Expectations changed because of the story:

| Tests | Change | Reason |
|---|---|---|
| `cart`, `orders`, `checkout` e2e | cart and order answers gain `serviceFeeXaf` (and `totalBeforeDeliveryXaf`); totals include the fee (14 000 → 15 690, …) | requirements |
| `payments`, `payments-orange`, `payments-duplicate` e2e | 14 000 → 15 820, 14 500 → 16 320 asked | the payment asks the order's total |
| `mark-paid` e2e | no `commissionRateBps` in the result; the order holds its rates before payment | rates copied at creation |
| `seller-parcel`, `seller-orders`, `new-order-email` e2e and specs, web seller tests | money is `{ booksXaf, deliveryFeeXaf, shopFeeXaf, payoutXaf }`; rows and email give « pour vous » | requirements |
| `reader-orders`, `connected-home`, `discover`, `drafts` e2e, `cart-world` fixture | direct order writes give the five columns; the pickup body sends the fee shown | NOT NULL without default |
| web `sell`, `stores`, `home`, `help-page`, `listing-form` | texts without a rate | AC 10 |
| web `cart`, `checkout`, `orders`, `handover-code`, `order-contact`, `order-page-payment`, `rate-limited`, `terms-reopen`, `cart-one-shop`, `seller-suspended` | fixtures gain the new fields | the API's types |

## Design

- `Pricing.current(db)` takes the caller's client, so that 08-12 reads its table inside the order's transaction without touching a caller.
- `orders.service.ts`, `createOnce`: after the `CART_CHANGED` check, read `pricing.current(tx)`, compute, compare `buyerFeeXaf` with `choice.serviceFeeXaf`, then write. The error rolls the holds back, as `cartChanged` does.
- Dependency-cruiser: `pricing-boundaries` (`pricing` → `prisma`, `common`, generated `client` and `enums`), `pricing-public-only`; `cart` and `orders` gain `pricing/public`. `orders-no-payments` stays.
- Migration, in this order: columns added nullable; UPDATE (`("booksXaf"::bigint * rate + 5000) / 10000`: an `int` overflows from about 2 150 000 F of books at 10 %); NOT NULL; `Order_amounts` dropped and written again; the new CHECKs. `Order_commissionRateBps_range` stays 0–10 000 (old orders).
- Web, 409: a `feeChanged` failure in `lib/checkout.ts`, handled as `cartChanged` is (toast, `router.refresh()`, same key).
- `ServiceFeeLine` (`label`, amount, popover) used by the three reader's summaries; renders nothing at 0.

## Screens

390 px and 1440 px, `/fr` and `/en`. Amounts: N1, the cart before delivery.

| Screen | Must show |
|---|---|
| Cart, 1440 px summary | « 2 livres 13 000 F »; « Frais de service 1 690 F » and its « i »; « Livraison ou retrait · Au choix, à l’étape suivante »; « Total estimé 14 690 F » |
| Cart, 390 px bar | « 2 livres · hors livraison »; 14 690 F; « dont 1 690 F de frais »; « Commander » |
| Checkout, summary (both widths) | « Livres 13 000 F »; « Livraison 1 000 F »; « Frais de service 1 690 F » and its « i »; « Total à payer 15 690 F »; the terms without the last sentence |
| Checkout, 390 px bar | « Total »; 15 690 F; « dont 1 690 F de frais »; « Payer 15 690 F » on one line |
| Checkout, fee changed | the toast; the new fee and total; « Payer » ready again |
| Explanation (popover) | the text; opens by touch and Enter, closes with Escape, stays inside 390 px |
| Order page | the same three lines and total; no fee line on an order of before |
| Shop, list of parcels | « 14 000 F pour vous » in place of the total |
| Shop, parcel, « L’argent » | Livres, Livraison, « Frais de service à votre charge − 845 F » (N2 only), « Pour vous, après la remise » |
| Listing studio, preview | « Vous recevrez » = the price typed; the note; no commission row |
| `/sell`, « Tarif » | the title; the lead; 7 500 F sold, 0 F of fees, 7 500 F paid |
| Home (sellers), bookshops page, `/sell` description | the texts below |
| Help | the new question under « Payer »; the sellers' answer |

| Key | fr | en |
|---|---|---|
| `checkout.terms` | En payant, vous acceptez les conditions de {shop} et la politique de remise et de litige de Binah Shelf. | By paying, you accept {shop}’s terms and Binah Shelf’s handover and dispute policy. |
| `serviceFee.label` (new) | Frais de service | Service fee |
| `serviceFee.about` (new, the button's name) | À quoi servent les frais de service ? | What is the service fee for? |
| `serviceFee.text` (new) | Ils couvrent le paiement Mobile Money et le service Binah Shelf. Ils se calculent sur le prix des livres, jamais sur la livraison. | It covers the Mobile Money payment and the Binah Shelf service. It is worked out on the price of the books, never on delivery. |
| `serviceFee.included` (new) | dont {fee} de frais | incl. {fee} fee |
| `errors.SERVICE_FEE_CHANGED` (new) | Les frais de service ont changé : ils sont maintenant de {serviceFeeXaf, number} F. Vérifiez le total avant de payer. | The service fee changed: it is now {serviceFeeXaf, number} FCFA. Check the total before paying. |
| `sellerParcel.money.shopFee` (replaces `commission`, `noRate`) | Frais de service à votre charge | Service fee, your part |
| `sellerParcels.forYou` (new) | {amount} pour vous | {amount} for you |
| `listingForm.preview.note` (`commission` goes) | Votre prix en entier, après la remise. Le lecteur paie des frais de service en plus. | Your full price, after the handover. The reader pays a service fee on top. |
| `sell.tariff.title` / `titleEnd` | Votre prix, / versé en entier. | Your price, / paid in full. |
| `sell.tariff.lead` | Publier est gratuit, sans abonnement. Le lecteur paie des frais de service en plus du prix de vos livres, et les voit avant de commander. | Publishing is free, with no subscription. The reader pays a service fee on top of the price of your books, and sees it before ordering. |
| `sell.tariff.fee` (replaces `commission`) | Frais à votre charge | Fees you pay |
| `sell.metaDescription`, `stores.list.call.body` | Ouvrez votre boutique sur Binah Shelf : publication gratuite, sans abonnement. | Open your bookshop on Binah Shelf: free to publish, no subscription. |
| `home.seller.payout` (replaces `commission`) | Votre argent arrive par Mobile Money après chaque remise. | Your money comes by Mobile Money after each handover. |
| `help.faq.items.fees.q` (new, topic « Payer ») | Que sont les frais de service ? | What is the service fee? |
| `help.faq.items.fees.a` | Ils couvrent le paiement Mobile Money et le service Binah Shelf. Ils se calculent sur le prix des livres, jamais sur la livraison. Vous les voyez dans votre panier, puis avant de payer. | It covers the Mobile Money payment and the Binah Shelf service. It is worked out on the price of the books, never on delivery. You see it in your cart, then before you pay. |
| `help.sellers.items.commission.q` | Que me coûte une vente ? | What does a sale cost me? |
| `help.sellers.items.commission.a` | Rien : vous recevez le prix de vos livres et vos frais de livraison en entier. Le lecteur paie des frais de service en plus. Ce partage est fixé au moment de la commande et ne change plus ensuite. | Nothing: you receive the price of your books and your delivery fee in full. The reader pays a service fee on top. This split is set when the order is placed and never changes afterwards. |
| `help.sellers.lead` | Frais, stock et validation de votre boutique. | Fees, stock and your shop’s review. |
| `help.reach.sellers.hint` | Frais, stock, validation | Fees, stock, approval |
| `pages.sellerMoney.description` | Ici : vos ventes et vos versements. | Here: your sales and your payouts. |

New-order email: subject « … · 14 000 F pour vous » / “… · 14,000 F for you”; in the line, « Total 14 000 F » becomes « Pour vous : 14 000 F » / “For you: 14,000 F”.

## Security Questions (for the STRICT review)

- Can a client choose its fee or its total, or be charged another one than it saw?
- Can an order exist without its rates, or with fees that do not match its total?
- Does the reader ever learn the shop's part, or the shop the reader's total?

## Test Plan

Unit: 1, 11. e2e: 2 to 6 (`Pricing` replaced by a double whose rates the test changes: `overrideProvider(Pricing)`), 9 (API and email). Migration on a scratch database: 7. Web: 5, 8, 9, 10. Browser (`cdt`): 12, with 13 000 F of books and 1 000 F of delivery, `PROVIDER_FEE_BPS=300`.

## Risks for the reviewer

- Whether MMGate or the operator takes something from the payer **on top** of the amount asked is unknown (study §7, question 1). If so, « Total à payer » is not all she pays, and the explanation must say it. Read in the real-money tests.

## Acceptance Traceability

1. `apps/api/src/pricing/service-fees.spec.ts::%s: %i F of books, %i F of delivery` (N1…), `::R1 and R2: 4 000 F of the 13 000 F refunded`, `::R3…`, `::R4…`, `::for any split of the books, no part is negative and the parts sum to the stored fees`
2. `apps/api/test/service-fees.e2e-spec.ts::AC 2: 10 % + 3 % on 13 000 F delivered for 1 000 F…`
3. `apps/api/test/service-fees.e2e-spec.ts::AC 3: the reader pays half…`
4. `apps/api/test/service-fees.e2e-spec.ts::AC 4: rates changed after the order…`
5. `apps/api/test/service-fees.e2e-spec.ts::AC 5: she saw 1 690 F, the rates now give 1 430 F…` (nothing written, the next « Payer »), `::two « Payer » of the same key at the same moment…`; page: `apps/web/__tests__/checkout.test.tsx::409 SERVICE_FEE_CHANGED (story 08-03)…`
6. `apps/api/test/service-fees.e2e-spec.ts::AC 6: %s is refused (400) and nothing is written`
7. `apps/api/test/migrations/order-service-fees.e2e-spec.ts::keeps every old order’s total and shop’s share…`, `::rolls back while no reader was charged a fee…`, `::refuses to roll back once a reader has a fee…`, `::the file is safe by itself: a plain « psql -f »…`; `apps/api/test/service-fees.e2e-spec.ts::AC 7: an order of before the story, awaiting payment, is paid for its old total…`
8. `apps/web/__tests__/cart.test.tsx::the service fee (story 08-03)…`, `::a fee of zero shows no line…`, `::the order page shows the order's own service fee…`; `apps/web/__tests__/checkout.test.tsx::the service fee (story 08-03)…`; `apps/web/__tests__/client-messages.test.ts::the segment each page really wraps them in carries the serviceFee group`. The explanation is opened by click and closed by Escape in jsdom; touch, Enter and Escape tried in Chrome (tasks.md, Result).
9. `apps/api/test/service-fees.e2e-spec.ts::AC 2…`, `::AC 3…` (list, parcel, email); `apps/api/test/new-order-email.e2e-spec.ts`; `apps/web/__tests__/seller-parcel.test.tsx::money block: … no fee line at zero…`, `::money block: the shop's part of the fee…`
10. `apps/web/__tests__/service-fee-messages.test.ts::%s says neither` (legal terms left out, see Decisions); `apps/web/__tests__/help-page.test.tsx`
11. `apps/api/src/pricing/pricing.config.spec.ts::refuses %s, naming the variable` (the parser; `Pricing` reads it when built, so the API does not start: not tried by booting one)
12. Browser check of 31/12/2026 (tasks.md, Result).

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

- Update, as we deploy (docs/deployment.md, « Une migration » and « Publier une nouvelle version »): the API is not stopped.
  1. Manual Deploy of `binah-api`: the pre-deploy applies the migration while the old API still serves. Until the new API takes the traffic, every « Payer » answers 500 (the old code names none of the new columns).
  2. Promote the web build. Until then a « Payer » from an old page answers 400 (no `serviceFeeXaf`), and an old shop page reads money fields the API no longer answers. After it, a page left open must be reloaded.
- That window is accepted: payment is not open yet and nobody orders. Nothing is written in it, so no order gets a wrong fee.
- Closing it was looked at and left: a column default would let the old code place an order with no fee or commission, and a body without `serviceFeeXaf` could only be accepted safely when the fee is 0, which is not the launch rate.
- Going back: stop the API, run the rollback file (`psql -v ON_ERROR_STOP=1 -1 -f …`), start the old code. The file first refuses if any order has `buyerFeeXaf > 0`: the old rule « total = books + delivery » would be false for it, and removing the column would lose what its reader paid. It puts `commissionRateBps` back to nullable and leaves its values.
- Once a fee has been charged, there is no way back: correct forward. To stop charging at once: `COMMISSION_RATE_BPS=0` and `PROVIDER_FEE_BPS=0`, restart; new orders have no fee for anyone. Since story 08-12, once rates are saved in « Guichet · Réglages » these variables no longer apply: set the commission and the provider’s fee to 0 there, no restart.

## Review findings

### Round 1 — FAIL (Opus, money and situations)

- [x] P1-1 apps/web/lib/client-messages.ts:41 — `serviceFee` is missing from the `orders` segment: /orders/<ref> shows the fee with no label, the « i » has no name and opens an empty panel — fix: add it; the order page's tests render with the page's own segment; a guard in `client-messages.test.ts`.
- [x] P2-1 prisma/rollbacks/20261231120000_order_service_fees.down.sql, docs/deployment.md — the runbook's `psql -f` has no `ON_ERROR_STOP` nor `-1`: « Rollback refused » is printed, then the columns are dropped — fix: the file is safe by itself, and the runbook says `-v ON_ERROR_STOP=1 -1`.
- [x] P2-2 « stop the API, migrate, start API and web together » is not how we deploy (the pre-deploy migrates while the old API serves) — fix: write the real order of steps and accept the window, payment not being open.
- [x] P3-a service-fees.e2e-spec.ts, « two « Payer » with different keys » stays green without the fee comparison — fix: the stale call goes first, deterministically.
- [x] P3-b service-fees.e2e-spec.ts, « two « Payer » of the same key…, the rates moving » — the rates never move — fix: make them move.
- [x] P3-c components/orders/service-fee-line.tsx — the popover has no accessible name — fix: name it from the label.
- [x] P3-d docs/project-context.md and dossier-technique.md decision 12 are stale — fix: update both.
- [x] P3-e tasks.md, the terms to-do — raising `TERMS_VERSION` is not a choice, the published terms promise it — fix: « raise it », merged with 08-01's line, then `node scripts/launch-checklist.mjs`.

### Round 2 — PASS (Opus, money, the whole diff again on develop alone)

No P0, P1 or P2. Round 1's fixes hold. 16 deliberate breaks, 16 seen red.

- [~] P3-1 `Order_amounts` — the database does not tie the fee to the order's rates; only a direct SQL write or a second writer could disagree — left to 08-04, which writes money next to it.
- [~] P3-2 `home.seller.payout`, `sell.*.lead` — « après chaque remise » is loose: the money is released 24 h after, and paid once a day at 10 h from 500 F — left to 08-06, which owns the payout and its texts, before payment opens.
- [~] P3-3 the migration locks `Order` for its whole backfill (11.8 s on 200 001 rows) — accepted: nobody orders yet. Not a form to reuse on a table with traffic.
- [~] P3-4 the published terms still say 10 % — the owner's step, already in Human to-do with `TERMS_VERSION`.
