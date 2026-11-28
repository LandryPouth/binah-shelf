# Tasks — Story 02-01

## Status: in-progress

## Pre-Implementation

- [x] Read `RULES.md`, this story's `spec.md` and `plan.md`, the boards Connexion*, and Bethl's auth files named in `plan.md`

## Implementation

- [x] `User` and `Session` models, migration
- [x] `identity` module: register, login, me; password hashing; cookies; throttle
- [x] `identity/public` and the dependency-cruiser boundary rule
- [x] Same-origin rewrite; server API client forwards cookies; `getSessionUser()`
- [x] Sign-in modal from the boards (global overlay model, `/login` and `/signup` as redirects); safe `next`; account avatar initials
- [x] OpenAPI and client types regenerated

## Validation

- [x] Commands of `plan.md` green
- [x] Rendered at 390 px and 1440 px with `cdt`; sign-up and sign-in on the Android emulator with the virtual keyboard, then the emulator closed

## Result

What shipped: the `identity` module on `@nestjs/authentication` (register, login, me; httpOnly cookies, rotating refresh families stored hashed, CSRF origin check), migrations `20261128120000_accounts` and `20261128160000_accounts_hardening`, shared zod rules, the same-origin rewrite and the session read on the web, the initials avatar, and sign-in in a modal over the page (global overlay model driven by the address; `/login` and `/signup` redirect to it).

Checked in the browser (2026-11-28, criterion 10):
- Desktop Chrome at 1440 px: `/login?next=/cart` → `/?modal=login&next=%2Fcart`, centred dialog, focus in the email field; switching to sign-up inside the modal, then creating an account, landed on `/cart` with the modal closed; `document.cookie` showed no token; the avatar link read « Mon compte, Aïcha Ngono ». No close button drawn; the focus ring of the fields not clipped; Tab reached every field and button, Escape closed it.
- Android emulator (Pixel 8, Chrome): the bottom drawer, the virtual keyboard open on the password field left the submit button visible; sign-in closed the drawer and stayed on `/`, « Moi » then opened `/account`. Emulator closed afterwards. The temporary account `verif-0201@example.com` and its sessions were deleted.

Independent STRICT review (2026-11-28): fail, 1 P0, 4 P1, 8 P2, 1 P3 — all fixed in this story except where noted:
- P0, one rate-limit bucket for every visitor behind the web rewrite → `TRUST_PROXY_HOPS` tracker, `/me` skips the throttler, no `/me` call without an access cookie.
- P1, login limit keyed on email only → per address and email, failures only, plus 30 attempts a minute per address.
- P1, `Secure` cookies off when `NODE_ENV` is unset → fail closed.
- P1, criterion 10 without evidence → recorded above.
- P1, a short wrong password answered 400 → `LoginDto` accepts 1–128 characters; e2e proves 401.
- P2: closing an overlay now replaces the address (Back never reopens it); the bar keeps the page's query when it opens the modal; `Session.expiresAt` index and a lower-case check on `User.email` (second migration); rollback text corrected; traceability fixed; `@nestjs/authentication` reachable from `identity` only (dependency-cruiser), and the cruiser's `exclude` no longer hides packages whose entry sits in `dist/`.
- P2 scrypt memory → recorded in Decisions, open for the user (Human to-do).
- P3 `API_URL` read at build time → documented in `apps/web/.env.example`.

Independent STRICT review, round 2 (2026-11-28): fail, 1 P0, 1 P1, 3 P2, 6 P3.
- P0, round 1's address fix did not hold: Next's rewrite appends nothing to `X-Forwarded-For`, so honest visitors still shared one bucket and a forged header picked a fresh one → the web names the visitor with a shared proof (`EDGE_PROXY_SECRET`, `proxy.ts`, `lib/edge.ts`), the API trusts only that; checked through the real rewrite.
- P1, the throttler wiring had no test → `test/identity/rate-limits.e2e-spec.ts` (own app with low limits): two visitors, two buckets; an address claimed without proof picks none; the login cap per address.
- P2: attempts counted before the password check (parallel attempts cannot pass the limit); IPv6 /64, ports and IPv4-mapped addresses normalised; every page renders per request (recorded in Decisions).
- P3: `/me` throttled again (now per visitor); `TRUST_PROXY_HOPS` must be a whole number (refused at startup); ASCII-only email local part (agrees with the lower-case check); plan text corrected (close with replace, shared rules). Left: closing leaves an equal history entry (Back then stays on the page once); eviction past 50 000 keys scans the map; no negative fixtures for the dependency-cruiser rules (the identity rule was shown to fire by hand); server renders of public data (`api`) still share the web server's bucket.

Independent STRICT review, round 3 (2026-11-28): **pass**, 0 P0, 0 P1, 1 P2, 3 P3.
- P2, rewrites matched any case (`/API/v1/…`) while the proxy matched exactly → `caseSensitiveRoutes`, and `edge.test.ts` checks with Next's own matcher that the proxy covers the API paths.
- P3: a success forgives only in the window it was counted in (unit test, shown red without the check); outside Vercel in production the web names no one rather than trusting the browser's `x-forwarded-for`. Left: the email syntax difference between `IsEmail` and zod (Decisions).

Known for 02-02: the refresh cookie is scoped to `/api/v1/auth`, so a server render of a page never receives it; the silent refresh has to run through the `/api/v1/auth/refresh` route (client) or the cookie path has to change.

## Human to-do

- [ ] (before: deploy) Set the same `EDGE_PROXY_SECRET` on the web (Vercel) and the API (Render); without it every visitor shares one rate limit. On Render, `TRUST_PROXY_HOPS=1` for direct calls (check the `X-Forwarded-For` chain first).
- [ ] (before: deploy) Confirm the password hashing cost: scrypt logN 17 needs an API instance of at least 1 GB, or switch to logN 16.
- [ ] (before: deploy) `FRONTEND_URL` lists every web origin; `NODE_ENV=production` and `API_URL` set before `next build`.
- [ ] (before: next-story) In the main checkout, `apps/api/.env`: `JWT_SECRET` of at least 32 bytes (`openssl rand -base64 48`), or the API refuses to start.

### Rollback Notes

- Code: revert the merge commit.
- Data: the migrations only add objects. Down script (dev or test database only):
  `DROP TABLE "RefreshToken", "Session", "User"; DROP TYPE "Role";` then delete the two rows of `_prisma_migrations` (`20261128120000_accounts`, `20261128160000_accounts_hardening`).
- Config: `JWT_SECRET`, `EDGE_PROXY_SECRET`, `TRUST_PROXY_HOPS`, `LOGIN_IP_LIMIT` can stay; nothing reads them after a revert.
