# Tasks — Story 08-03

## Status: done

## Pre-Implementation

- [x] 08-02 finished; its last fixes are in this branch (merge them first)
- [x] Read spec.md, plan.md (the « Screens » table gives every text), rules A1–A3
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

In this order. Tests first in each step: see them fail, then write the code.

- [x] 1. **The calculation.** `src/pricing/service-fees.spec.ts` with N1–N11, R1–R4 and a loop of random splits; then `service-fees.ts`. `pricing.config.spec.ts`, then `pricing.config.ts` (move `COMMISSION_RATE_BPS` out of `orders/payment.config.ts` and its spec). `Pricing`, the module, `public/index.ts`, the dependency-cruiser rules.
      `cd apps/api && pnpm exec vitest run src/pricing`; `pnpm run lint:deps`
- [x] 2. **The migration.** `test/migrations/order-service-fees.e2e-spec.ts` (copy the frame of `payments-orange.e2e-spec.ts`): the four old orders of AC 7, one of 3 000 000 F of books (overflow: fee 300 000), the rollback, its refusal, the second run. Then the SQL, the rollback file, `schema.prisma`, `prisma generate` (through `heavy`).
- [x] 3. **The order.** `test/service-fees.e2e-spec.ts` (AC 2 to 6), then `cart` (`serviceFeeXaf`, `totalBeforeDeliveryXaf`), `checkout.dto.ts`, `orders.service.ts`, `orders.dto.ts`, the error code (API and shared), `mark-paid.ts` (no rate any more).
- [x] 4. **Fix the tests and the seed that write or read orders** (list in plan.md): `cart-world.ts` sends the fee read from `GET /v1/checkout`; direct writes give the five columns; `seed-demo.ts` uses `serviceFees`. No test keeps a total without its fee by setting the rates to 0.
- [x] 5. **The shop's side, API.** `seller-parcel`, `seller-orders`, `new-order-mail` (specs first); delete `commission.ts`.
- [x] 6. **OpenAPI and client**: `heavy pnpm run generate:api`.
- [x] 7. **Web, reader**: `ServiceFeeLine`, cart, checkout (line, bar, `feeChanged`), order page.
- [x] 8. **Web, shop and texts**: parcel, list, listing preview, `/sell`, home, bookshops, help; then delete the four names of `packages/shared/src/money.ts`. A test searches both catalogues (AC 10).
      `cd apps/web && pnpm exec vitest run __tests__/checkout.test.tsx __tests__/cart.test.tsx` (one or two files at a time)
- [x] 9. **Docs**: `common/config/env.ts`, `.env.example`, `docs/deployment.md` (both variables, new bounds); `docs/product/business-rules.md`: A1 (stories 08-03 and 08-12), A8 (7 days, as the owner decided on 15/12).

An e2e file runs through `binah-heavy` (test database), alone.

## Validation

- [x] `grep -rnE "COMMISSION_RATE_PERCENT|orderCommissionXaf|sellerPayoutXaf|Aucun frais ajouté|No fee added" apps packages` finds nothing outside generated files and the test of AC 10
- [x] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`: every line of « Screens » (both done, see Result)

## Human to-do

- [ ] (before: deploy) In the real-money tests: is the payer charged exactly the amount asked, or more? Read MMGate's fees for a collection and for a payout, MTN and Orange, then set the provider rate (dearer collection + dearer payout) in « Réglages » (08-12), or `PROVIDER_FEE_BPS` (3 % = 300) if 08-12 is not there yet.
- [ ] (before: deploy) Deploying 08-03, in this order: check that payment is still closed and nobody orders; Manual Deploy of `binah-api` (its pre-deploy applies `20261231120000_order_service_fees` while the old API serves: every « Payer » answers 500 until the new one takes over); then at once Promote the web build (until then an old page's « Payer » answers 400; a page left open is reloaded). No order is written in that window. Way back: `prisma/rollbacks/20261231120000_order_service_fees.down.sql`, which refuses once a reader has been charged a fee.

The terms' payment section (the service fee) is part of 08-01's to-do on the terms: one change of the texts, one new `TERMS_VERSION`.

## Result

The reader pays a service fee on the price of the books (10 % of commission plus the provider rate, 0 % until set), kept on the order from its creation with its three rates and both shares. The shop receives its books and delivery in full. One calculation, in the API (`src/pricing`). Simulated provider only.

Worked example (N1, `PROVIDER_FEE_BPS=300`): 13 000 F of books, 1 000 F of delivery, fee 1 690 F. The reader pays 15 690 F, the shop receives 14 000 F, we keep 1 690 F before MMGate's fees.

Commits: `1ae8a1b7` (calculation), `801a678a` (order, migration, screens), then this record.

Targeted runs, e2e on `binah_s0803_test`:
- API e2e: the 27 files that write or read orders, 346 tests: 344 passed, 2 expectations then corrected (the cart's two new fields) and their 2 files passed (23 tests). Last run on the final code: `service-fees` and `migrations/order-service-fees`, 26 passed with `CI=true`.
- API unit: the commit hook's related run, 1 683 tests, 1 failed (error codes out of alphabetical order), fixed (`src/common/errors`, 16 passed) and the commit's run then passed. `src/pricing`, `common/config`, `common/errors`, `orders`, `cart`, `legal-register`: 27 files, 179 passed with `CI=true`.
- Web: 81 test files that read the catalogues, the client namespaces or the checkout, 1 603 passed. `packages/shared` `money.test.ts`: 6 passed.
- Typecheck (all packages), lint of API and web (no error), `lint:deps`, `check-messages`, `check-native-elements`, `check-tokens`: green. `generate:api` leaves no diff.
- Seen failing first: the calculation (modules missing), the migration (9 of 10 against the columns alone). Checked after the code by breaking it on purpose: AC 5 fails without the fee comparison, the same-key race fails without the key read under the lock. The web tests were written first but not run before the code.

Review round 1 (31/12, plan.md « Review findings ») fixed in `495ce6a5`, `669a2d4c`, `b56e45e7`, `a08c6e2a`, `4bd968b5`, `1bd1612c`:
- the order page showed the fee with no label (`serviceFee` missing from the `orders` segment): added; the order page's tests render with that segment, and `client-messages.test.ts` checks the segment each page really uses;
- the rollback file is one block: refused, it changes nothing even with a plain `psql -f` (tested with `psql`);
- the deploy order is written as it is, with its window (plan.md, Rollback);
- the two « Payer » races now decide what they claim: each seen failing on a mutation (no fee comparison; a fee check before the key is read);
- the popover has a name; `project-context.md`, decision 12 and the terms to-do updated.
Runs after the fixes: `service-fees` and `migrations/order-service-fees` e2e, 28 passed with `CI=true`; web order, cart, checkout and client-messages tests, 162 passed, then `cart` and `checkout` 49 passed after the popover; typecheck and lint of API and web, exit 0.

Browser check (AC 12), Chrome through `cdt`, API and dev server of this branch on the private database `binah_s0803_browser` (demo seed; two prices, one address and two orders set by SQL to match N1, N2 and an order of before), simulated provider, `PROVIDER_FEE_BPS=300`. 390 and 1440 px, `/fr` and `/en`, for: cart (summary and phone bar), checkout (summary, bar with « Payer 15 690 F » on one line), rate changed meanwhile (API restarted at 100 then 300: refused once, nothing written, new fee and total, « Payer » ready), order page, an order with no reader's fee (no line), the shop's parcel list and parcel (N1: no fee line; N2: − 845 F, 13 155 F), listing preview, `/sell`, home, bookshops, help. No horizontal overflow, raw key or denial of a fee found. Explanation: on the phone checkout in both languages by touch (a trusted touch event sent to the emulated page, not a real device), Enter and Escape, inside 390 px; by click also in French and on desktop. One payment, `/fr` at 1440 px: 15 690 F asked of the provider, order `PAID`. Console: only the 409 of the refused « Payer ».

Full verify green on `7730e24a` (31/12, story merged with develop alone, without epic 15): typecheck, lint, 26 min of tests, lint:deps.

Review round 2 (31/12, Opus, whole diff again): PASS, four P3 recorded in plan.md.

Not done here: a production build, a real phone, any real MMGate call.

### Rollback Notes

Revert the story's commits, then `apps/api/prisma/rollbacks/20261231120000_order_service_fees.down.sql` (`psql -v ON_ERROR_STOP=1 -1 -f …`), API stopped. It refuses, changing nothing, if an order has a reader's fee or if a shop's kept share differs from the old commission formula. Once a fee has been charged, correct forward; to stop charging: `COMMISSION_RATE_BPS=0` and `PROVIDER_FEE_BPS=0`, restart (since story 08-12, once rates are saved in « Guichet · Réglages »: set both to 0 there instead). Proved by `test/migrations/order-service-fees.e2e-spec.ts`.

## Test Exemption

Tests changed with the behaviour they describe; none weakened. The titles removed, each with its reason:

| File | Test (title at the base) | Reason |
|---|---|---|
| `apps/api/src/orders/commission.spec.ts` | « 11 800 F at 1 000 bps gives 1 180 F; … », « rounds half up: … », « refuses a fractional or negative amount … », « gives the same amounts as packages/shared on every case » | `commission.ts` goes (spec): `pricing/service-fees.spec.ts` covers amounts, rounding and refusals; no twin in `shared` any more |
| `apps/api/src/orders/payment.config.spec.ts` | « defaults: 2 hours to accept, a 10 % commission » | renamed: the commission's parser moved to `pricing/pricing.config.spec.ts` |
| `packages/shared/src/money.test.ts` | the two blocks `commissionXaf` and `orderCommissionXaf and sellerPayoutXaf` | the four functions go (spec) |
| `apps/web/__tests__/listing-form.test.tsx` | « computes the preview from the shared rate, rounded as the commission is » | the seller receives the price in full |
| `apps/web/__tests__/sell.test.tsx` | « 10 % and the example follow the constant », « a rate changed in the shared constant moves … » | no rate on a seller screen; replaced by the tariff and home tests |
| `apps/web/__tests__/seller-parcel.test.tsx` | « money block: books, delivery, commission at the copied rate, « Pour vous » » | replaced by two tests: no fee line at zero, the shop's part when it has one |
