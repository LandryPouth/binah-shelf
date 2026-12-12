# Tasks — Story 14-03

## Status: in-progress

## Pre-Implementation

- [x] Epic 07 landed on `develop` (07-01 to 07-04: cart, orders, checkout)
- [x] Read this story's `spec.md`, `plan.md`, the epic index (Porting rules) and the bethl sources

## Implementation

- [x] Port the throttler specs (red), then the guards on top of `clientIp`
- [x] Named `perUser*` throttlers; guard on cart writes, order creation, listing creation; `RATE_LIMITED`
- [x] Web 429 message fr/en

## Validation

- [x] Commands of `plan.md` green, via `binah-heavy ai-flow verify` (evidence `.coding-flow/runs/2026-12-12T18-07-41-732Z-verify.json`)

## Human to-do

## Acceptance Traceability

1. per-account cart limit across IPs, another account on the same IP passes — `apps/api/test/per-account-limits.e2e-spec.ts::cart writes across IPs: the 31st in a minute is 429 RATE_LIMITED with Retry-After; another account on the same IP still writes` (DB e2e, run by hand on a test DB and in verify)
2. 6th order in a minute / 21st in an hour: 429, no order nor hold — `apps/api/test/per-account-limits.e2e-spec.ts::orders per minute and hour: the 6th attempt in a minute is 429 and creates no order nor hold; the 21st in an hour too` (the e2e's 21 attempts fall within a minute, so the 1 h window itself is proven by `apps/api/src/common/throttler/user-throttler.guard.spec.ts::the limits the spec names, raised only by their variables`, which asserts each TTL — review 2)
3. /64 and IPv4-mapped buckets — `apps/api/src/common/throttler/app-throttler.guard.spec.ts::one IPv6 subscriber (its /64) is one bucket` and `::an IPv4-mapped IPv6 address is its IPv4`
4. signed out is 401 before the per-user count — `apps/api/test/per-account-limits.e2e-spec.ts::signed out is 401 before the per-user limiter counts it` (+ `user-throttler.guard.spec.ts::the per-user guard counts only the limits its route names`)
5. 429 message fr/en on cart and checkout, page usable — `apps/web/__tests__/rate-limited.test.tsx::/%s/cart: …`, `::/%s/checkout: …`, `::/%s, a copy's page: …` (fr and en each)

## Result

- API: `common/throttler/` — `per-user-limits.ts` (the limits, one comment each), `throttler-options.ts` (module options: `default` per address via `clientIp`, `perUser*` per account), `app-throttler.guard.ts` (global, ignores `perUser*`), `user-throttler.guard.ts` (`UserThrottlerGuard`, `@PerUserLimit`, plain `Retry-After`). Wired on `PUT/DELETE /v1/cart/items/:id`, `DELETE /v1/cart`, `POST /v1/orders`, `POST /v1/seller/listings`. OpenAPI regenerated (429 descriptions).
- Web: `rateLimited` failure in `lib/cart.ts` and `lib/checkout.ts`; toast `states.rateLimited` (fr/en) on add-to-cart, the cart page and « Payer ».
- Review 1 (PASS, P3 only) fixed: raising variables ignored in production and logged at startup (unit test, seen red without the check); in-memory counts written as a known limit; neutral 429 wording in fr/en; dead code and env restore in the limits spec. The throttler unit specs were written first but not seen red; those that mock `ThrottlerGuard.handleRequest`, and `app-throttler.guard.spec.ts` (pre-existing `client-ip` behaviour), mirror the code: the real proof is the e2e `per-account-limits`.
- Tests: unit 11 (throttler) + client-ip 5; e2e `per-account-limits` 3 + `identity/rate-limits` 4 green on a test DB; web 23 (rate-limited + client-messages).

### Rollback Notes
