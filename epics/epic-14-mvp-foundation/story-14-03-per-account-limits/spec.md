# Story 14-03 — Un compte ne bloque pas le stock en boucle

## User Value

A reader's account — or a bot holding one — cannot fill and empty carts or create orders in a loop to keep the last copies held for 15 minutes, even by changing IP address. One IPv6 subscriber (a whole /64) counts as one client. Honest readers never notice the limits.

**Must land first:** epic 07 (the routes it protects).

## Requirements

- Ported from bethl `apps/api/src/common/throttler/{user-throttler.guard.ts,app-throttler.guard.ts}` (+ `user-throttler.guard.spec.ts`, `app-throttler.guard.spec.ts`, `proxy-addr-ipv4-mapped.spec.ts`) into `apps/api/src/common/throttler/`:
  - the global per-IP throttler keeps binah's tracker (`common/client-ip.ts`, header `x-binah-client-ip` behind the web server) and gains bethl's normalisation: an IPv6 address counts by its /64 prefix, an IPv4-mapped IPv6 (`::ffff:1.2.3.4`) as its IPv4;
  - a named throttler `perUser` counted by the session's user id, applied by `UserThrottlerGuard` **after** the session guard, only on the routes below; the global guard ignores it.
- Limits (per account, per minute unless noted), in one constant file with a comment each:
  - `PUT /v1/cart/items/:listingId` and cart deletes: 30;
  - `POST /v1/orders` (and the checkout route of 07-04 if separate): 5 per minute and 20 per hour;
  - `POST /v1/seller/listings` (listing creation): 30.
- Refusal: 429 with the existing error envelope, code `RATE_LIMITED`, and `Retry-After`; the web shows « Trop d’essais, réessayez un peu plus tard. » / "Too many tries, try again a little later." (review 14-03 round 1: the hourly block can last an hour) on these actions.
- `THROTTLE_LIMIT` (load scripts) and the test-suite skip keep working as today.

## Acceptance Criteria

- [x] Given one account, when it sends 31 cart writes in a minute from 31 different IPs, then the 31st gets 429 `RATE_LIMITED` with `Retry-After`; given a second account on the same IP, then its writes still pass.
- [x] Given one account, when it creates a 6th order within a minute (or a 21st within an hour), then 429 and no order nor hold is created.
- [x] Given requests from `2001:db8:1:2::a` and `2001:db8:1:2::b`, when tracked by the global throttler, then they share one bucket; given `::ffff:41.202.1.1` and `41.202.1.1`, then one bucket.
- [x] Given a signed-out request to a protected route, when sent, then the session guard answers 401 before the per-user limiter counts it.
- [x] Given the cart page and checkout on `/fr` and `/en`, when the API answers 429, then the message shows in that language and the page stays usable.

## Edge Cases

- A shop with several sellers behind one office IP is not hurt: per-user counts by account, and the IP limit (120/min) is unchanged.
- The order limit must count attempts refused for stock too (a bot probing availability).

## UX

Existing toast (Toasts board) for the message. No new screen.

## Out of Scope

CAPTCHA; device fingerprinting; per-account limits on reading routes.
