# Plan — Story 14-03

## Implementation Context

Bethl sources: `apps/api/src/common/throttler/{user-throttler.guard,app-throttler.guard}.ts` and the three specs in that folder.

Binah targets: `apps/api/src/common/throttler/*`, `apps/api/src/app.module.ts` (named throttlers, guard), `apps/api/src/common/client-ip.ts` (/64 and IPv4-mapped normalisation, if not already in `normaliseIp`), `apps/api/src/cart/cart.controller.ts`, `apps/api/src/orders/*.controller.ts`, `apps/api/src/listings/seller-listings.controller.ts`, `apps/api/src/common/errors/api-error.ts` (`RATE_LIMITED`), web cart/checkout/listing-form error handling, `apps/web/messages/{fr,en}.json`.

Execution mode: `STRICT` (refuses requests on money and stock paths). Scout pre-step: no.

Port: keep binah's `clientIp` as the source of the address (it trusts only `x-binah-client-ip` from the web server); take bethl's /64 grouping on top of it. `req.user` shape: binah's `@CurrentUser` payload, not bethl's `userId` field — read it from binah's guard.

## Decisions

- **Per-user limits sit after the session guard**: a signed-out flood is already 401 and counted by IP.
- **Order limit per minute and per hour**: a bot holding stock works over hours; a reader places a few orders a day.

## Test Plan

- TDD: port bethl's three specs (red), adapt to `clientIp`.
- e2e: 31 cart writes from rotating `x-binah-client-ip`; 6th order; two accounts same IP; 401 before count.
- Web Vitest: 429 message fr/en.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | per-account cart limit across IPs | `apps/api/test/per-account-limits.e2e-spec.ts::cart writes across IPs` |
| 2 | order limit, nothing created | `apps/api/test/per-account-limits.e2e-spec.ts::orders per minute and hour` |
| 3 | /64 and IPv4-mapped buckets | `apps/api/src/common/throttler/app-throttler.guard.spec.ts` |
| 4 | 401 before count | `apps/api/test/per-account-limits.e2e-spec.ts::signed out is 401` |
| 5 | message fr/en | `apps/web/__tests__/rate-limited.test.tsx` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge. No migration. Limits live in one constant file for a quick raise.
