# Plan — Story 14-03

## Implementation Context

Bethl sources: `apps/api/src/common/throttler/{user-throttler.guard,app-throttler.guard}.ts` and the three specs in that folder.

Binah targets: `apps/api/src/common/throttler/*`, `apps/api/src/app.module.ts` (named throttlers, guard), `apps/api/src/common/client-ip.ts` (/64 and IPv4-mapped normalisation, if not already in `normaliseIp`), `apps/api/src/cart/cart.controller.ts`, `apps/api/src/orders/*.controller.ts`, `apps/api/src/listings/seller-listings.controller.ts`, `apps/api/src/common/errors/api-error.ts` (`RATE_LIMITED`), web cart/checkout/listing-form error handling, `apps/web/messages/{fr,en}.json`.

Execution mode: `STRICT` (refuses requests on money and stock paths). Scout pre-step: no.

Port: keep binah's `clientIp` as the source of the address (it trusts only `x-binah-client-ip` from the web server); take bethl's /64 grouping on top of it. `req.user` shape: binah's `@CurrentUser` payload, not bethl's `userId` field — read it from binah's guard.

## Decisions

- **Per-user limits sit after the session guard**: a signed-out flood is already 401 and counted by IP.
- **Order limit per minute and per hour**: a bot holding stock works over hours; a reader places a few orders a day.
- **One named throttler per limit, not one `perUser`** (implementation, 2026-12-12): the spec's limits differ per route (cart 30/min, orders 5/min and 20/h, listings 30/min), so `perUserCart`, `perUserOrderMinute`, `perUserOrderHour`, `perUserListing` (`common/throttler/per-user-limits.ts`, one comment each). Bethl had a single `perUser` throttler for a single route. The global guard ignores every `perUser*` name.
- **A route opts in with `@PerUserLimit(...names)`** (metadata + `UseGuards(UserThrottlerGuard)` on the method): `UserThrottlerGuard` counts only the names its route lists, so a per-user limit never applies to a route by default (the throttler module runs every declared throttler on every route otherwise). Method guards run after the class's `JwtAuthGuard` / `@Roles` guards: signed out is 401 before any per-user count.
- **One bucket per account and limit, shared across routes**: the per-user throttlers' `generateKey` is `name-tracker` (Nest's default adds the class and handler), so `PUT` item, `DELETE` item and `DELETE` cart share the 30 a minute: a bot alternating add and remove gets no more.
- **Tracker**: binah's session user is `request.user.id` (`@nestjs/authentication` mirrors it on the request), not bethl's `userId`. With no user (the decorator misplaced on a public route) it falls back to `ip:<clientIp>`, never one shared bucket.
- **Address normalisation was already binah's** (`common/client-ip.ts` `normaliseIp`: /64, IPv4-mapped, ports; story 02-01). Bethl's `getTracker` on `req.ip` is not ported: the global throttler keeps `clientIp` (trusts only `x-binah-client-ip` with the edge proof). `app-throttler.guard.spec.ts` proves the buckets through the module's real tracker. Bethl's `proxy-addr-ipv4-mapped.spec.ts` is not ported: binah does not use Express's `trust proxy` (its hops are `TRUST_PROXY_HOPS` in `clientIp`, tested in `client-ip.spec.ts`).
- **`Retry-After` on a per-user refusal**: the library names a named throttler's header `Retry-After-<name>`; the per-user throttlers set no headers and `UserThrottlerGuard` sets the plain `Retry-After` on refusal. Body: the existing envelope, `RATE_LIMITED` (status map of `api-error.ts`).
- **Test skip as today**: bethl's `THROTTLE_DISABLED` is not ported; binah raises limits per variable for the e2e suite (`ORDER_IP_LIMIT` pattern). New: `CART_ACCOUNT_LIMIT`, `ORDER_ACCOUNT_LIMIT_MINUTE`, `ORDER_ACCOUNT_LIMIT_HOUR`, `LISTING_ACCOUNT_LIMIT`, read on each request, set to 1000 in `vitest.config.e2e.ts`; `per-account-limits.e2e-spec.ts` deletes them and runs the real limits. `THROTTLE_LIMIT` unchanged. Never set them in production (they only raise).
- **Web message**: `states.rateLimited` (fr/en), sent to the `cart`, `addToCart` and `checkout` segments only (the `cart` and `checkout` namespaces are still pending English, 12-03+, so the message lives in a translated group). The listing form already showed its own « rateLimited » (story 04-02).
- **Orders keep their per-address cap** (`ORDER_IP_LIMIT`, 20/min, review 07-01): unchanged, now beside the per-account ones.
- **Raising variables ignored in production** (review 1): `limitFrom` returns the default when `NODE_ENV=production`, and the app logs once at startup each raising variable set there (`ignoredLimitOverrides`). The e2e suite and load scripts keep raising them outside production.
- **Known limit: counts live in each process's memory** (review 1). The default throttler storage is in memory: a restart resets every bucket, and two instances overlapping during a deploy each keep their own count, so a bot timing its tries around restarts can exceed 20 orders an hour. Accepted for the MVP (one instance); move to a shared storage (Redis or Postgres) when the API runs several instances.
- **Wording of the 429** (review 1): « réessayez un peu plus tard » / "try again a little later", since the hourly order block can last up to an hour.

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

## Review findings

### Round 1 — PASS (security / bypass) — P1: 0
- [x] P3 apps/api/src/common/throttler/per-user-limits.ts:33-36 — `CART_ACCOUNT_LIMIT` / `ORDER_ACCOUNT_LIMIT_MINUTE` / `ORDER_ACCOUNT_LIMIT_HOUR` / `LISTING_ACCOUNT_LIMIT` set in production silently raise the limits — fix: ignore them when `NODE_ENV=production` (log a warning once at startup), with a unit test.
- [x] P3 per-user-limits.ts:24 (in-memory storage) — the 1 h order bucket resets on each restart and is per instance (two Render instances overlap at deploy) — fix: write it as a known limit in plan.md Decisions (shared storage later, with several instances).
- [x] P3 apps/web/components/checkout/checkout-view.tsx:173 + `states.rateLimited` — « réessayez dans une minute » while the hourly block can last up to 3600 s — fix: neutral wording (« réessayez un peu plus tard » / "try again a little later") in fr and en, test updated.
- [x] P3 apps/api/src/common/throttler/user-throttler.guard.spec.ts:96-115 dead `limits` and `process.env = saved`; :59-75 mocks `handleRequest` (mirrors the code); app-throttler.guard.spec.ts could never be red — fix: remove dead code, restore env by key, and say in tasks.md that the throttler unit specs were not seen red (the e2e is the real proof).

### Round 2 — PASS (tests / spec) — P1: 0
- [x] P2 apps/api/src/common/throttler/per-user-limits.ts:46,55 — the production guard trusts only `NODE_ENV === 'production'`; the repo treats an unset `NODE_ENV` as production (`code-rules.ts:62` devLike, `start:prod` sets none) — fix: honour the raising variables only when `NODE_ENV` is `development` or `test`, warn otherwise; unit case `{ CART_ACCOUNT_LIMIT: '1000' }` with no `NODE_ENV` → 30 and the warning.
- [x] P3 spec.md:18 — still « réessayez dans une minute » — fix: the new wording.
- [x] P3 apps/api/src/listings/seller-listings.controller.ts:45 — listing-creation limit never proven — fix: e2e, 31 `POST /v1/seller/listings` from one seller across IPs, the 31st is 429 `RATE_LIMITED`.
- [x] P3 test/per-account-limits.e2e-spec.ts:80-91 — the 21-in-an-hour e2e can't tell 1 h from 1 min — fix: cite the TTL unit test next to the e2e in tasks.md traceability row 2.
  - Fixed (review 2): the raising variables are honoured only when `NODE_ENV` is `development` or `test` (`overridesAllowed`); unset or any other value counts as production and is named at startup. Unit case `with NODE_ENV unset…` seen red without the fix. The listing-creation e2e was seen red with `@PerUserLimit('perUserListing')` removed.
