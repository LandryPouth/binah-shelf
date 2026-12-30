# Tasks — Story 08-03

## Status: planned

## Pre-Implementation

- [ ] 08-02 finished; its last fixes are in this branch (merge them first)
- [ ] Read spec.md, plan.md (the « Screens » table gives every text), rules A1–A3
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

In this order. Tests first in each step: see them fail, then write the code.

- [ ] 1. **The calculation.** `src/pricing/service-fees.spec.ts` with N1–N11, R1–R4 and a loop of random splits; then `service-fees.ts`. `pricing.config.spec.ts`, then `pricing.config.ts` (move `COMMISSION_RATE_BPS` out of `orders/payment.config.ts` and its spec). `Pricing`, the module, `public/index.ts`, the dependency-cruiser rules.
      `cd apps/api && pnpm exec vitest run src/pricing`; `pnpm run lint:deps`
- [ ] 2. **The migration.** `test/migrations/order-service-fees.e2e-spec.ts` (copy the frame of `payments-orange.e2e-spec.ts`): the four old orders of AC 7, one of 3 000 000 F of books (overflow: fee 300 000), the rollback, its refusal, the second run. Then the SQL, the rollback file, `schema.prisma`, `prisma generate` (through `heavy`).
- [ ] 3. **The order.** `test/service-fees.e2e-spec.ts` (AC 2 to 6), then `cart` (`serviceFeeXaf`, `totalBeforeDeliveryXaf`), `checkout.dto.ts`, `orders.service.ts`, `orders.dto.ts`, the error code (API and shared), `mark-paid.ts` (no rate any more).
- [ ] 4. **Fix the tests and the seed that write or read orders** (list in plan.md): `cart-world.ts` sends the fee read from `GET /v1/checkout`; direct writes give the five columns; `seed-demo.ts` uses `serviceFees`. No test keeps a total without its fee by setting the rates to 0.
- [ ] 5. **The shop's side, API.** `seller-parcel`, `seller-orders`, `new-order-mail` (specs first); delete `commission.ts`.
- [ ] 6. **OpenAPI and client**: `heavy pnpm run generate:api`.
- [ ] 7. **Web, reader**: `ServiceFeeLine`, cart, checkout (line, bar, `feeChanged`), order page.
- [ ] 8. **Web, shop and texts**: parcel, list, listing preview, `/sell`, home, bookshops, help; then delete the four names of `packages/shared/src/money.ts`. A test searches both catalogues (AC 10).
      `cd apps/web && pnpm exec vitest run __tests__/checkout.test.tsx __tests__/cart.test.tsx` (one or two files at a time)
- [ ] 9. **Docs**: `common/config/env.ts`, `.env.example`, `docs/deployment.md` (both variables, new bounds); `docs/product/business-rules.md`: A1 (stories 08-03 and 08-12), A8 (7 days, as the owner decided on 15/12).

An e2e file runs through `binah-heavy` (test database), alone.

## Validation

- [ ] `grep -rnE "COMMISSION_RATE_PERCENT|orderCommissionXaf|sellerPayoutXaf|Aucun frais ajouté|No fee added" apps packages` finds nothing outside generated files and the test of AC 10
- [ ] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`: every line of « Screens »

## Human to-do

- [ ] (before: deploy) In the real-money tests: is the payer charged exactly the amount asked, or more? Read MMGate's fees for a collection and for a payout, MTN and Orange, then set the provider rate (dearer collection + dearer payout) in « Réglages » (08-12), or `PROVIDER_FEE_BPS` (3 % = 300) if 08-12 is not there yet.

## Result

### Rollback Notes
