# Plan — Story 10-07

## Implementation Context

- **Execution mode: `STRICT`.** Authentication and authorization of the whole guichet, a migration, secrets at rest. Two consecutive PASS from fresh reviewers: security/bypass first (every admin route gated, no 403 leak to non-admins, replay, rate limit, timing-safe compares, secret never logged or returned after setup), then tests/spec.
- TDD for: the 404 gate (web and API), the second-factor guard, the TOTP window and replay, recovery codes, the limit, the reset script.
- **Branch:** from `develop` (independent of the open stories; 10-02 and 10-03 add admin routes: whichever lands second merges develop, and its routes inherit the guard through `@Roles('ADMIN')`).
- **Targets:**
  - Migration `admin_second_factor`: `Session.secondFactorAt timestamptz null`; table `SecondFactor` (`userId` PK FK User cascade, `secretCiphertext bytea`, `secretIv bytea`, `confirmedAt` null while pending, `lastUsedStep bigint`); table `RecoveryCode` (`id`, `userId` FK cascade, `codeHash` unique, `usedAt`). Rollback.
  - `identity/second-factor/`: TOTP (RFC 6238 over `node:crypto` HMAC-SHA1, no new dependency), cipher (AES-256-GCM), service, controller (`/v1/me/second-factor*`), limit (as `login-failures.ts`).
  - `identity/public/roles.ts`: an admin-only `@Roles('ADMIN')` refuses with 404 `NOT_FOUND` for non-admins and 403 `SECOND_FACTOR_REQUIRED` without the session's factor (read from the session `access-token.provider.ts` already loads); `roles-coverage.spec.ts` extended.
  - `identity/scripts/reset-second-factor.ts` and its spec (as `grant-role`).
  - Audit codes in `packages/shared/src/audit.ts` if 10-02 has landed, else the API's list.
  - Web: `(admin)/admin/layout.tsx` → `notFound()` for everyone but a confirmed ADMIN; the second-factor gate (`GET /v1/me/second-factor`) before the guichet's shell; setup screen with the QR code (server-rendered SVG; a small QR encoder in `apps/web` only if none exists), `InputOTP`, recovery codes; messages fr/en.
- **Commands:** api unit + e2e (private `TEST_DATABASE_URL`), web tests, typecheck; `heavy ai-flow verify --story` at close only.
- **Browser check:** `binah-heavy binah-serve`, a migrated copy of the dev DB, the existing admin account with a scratch password in the copy only; TOTP codes computed in the shell from the setup secret (`node -e`), never a real phone.

## Decisions

- TOTP + 10 recovery codes + reset script (owner 14/12); passkeys, approval by another admin and trusted devices are ideas.
- Second factor valid 12 h on its session (owner 14/12).
- 404 on pages and on the admin-only API for everyone else, signed out included (owner 14/12).
- **Admin-only = `@Roles('ADMIN')` alone.** It applies `ADMIN_GUARDS` (`HiddenAuthenticationGuard`, `RolesGuard`, `SecondFactorGuard`): the hidden guard turns the sign-in's 401/403 into the unknown route's 404 (no `WWW-Authenticate`), `RolesGuard` answers the same 404 to anyone but a confirmed ADMIN, then 403 `SECOND_FACTOR_REQUIRED`. `@SecondFactorExempt()` is allowed on `SecondFactorController` only (`roles-coverage.spec.ts` holds it). Routes open to several roles keep 401/403. Alternative rejected: a global exception filter rewriting 401/403 by path (hides bugs, harder to prove).
- **Session facts beside the user.** `secondFactorAt` and the session's ids travel in a `WeakMap` keyed on the `SessionUser` object `access-token.provider.ts` returns: `SessionUser` stays as `/v1/auth/me` sends it. Validity = min(code + 12 h, session expiry).
- **Wrong code = 400 `SECOND_FACTOR_INVALID`**, no factor = 409 `SECOND_FACTOR_NOT_ENROLLED`, setup once enrolled = 409 `SECOND_FACTOR_ENROLLED`. A failure is journaled in its own transaction, so the refusal never rolls it back.
- **Attempt limit in memory per account** (as `login-failures.ts`): one API process at launch. The reset script runs in its own process and cannot lift a running lock (it lifts after 15 min); noted for the owner.
- **`identity` may import `audit/public`** (dependency-cruiser `identity-no-domain` widened): the journal is the audit module's public API. The codes live in the second-factor service; `packages/shared/src/audit.ts` labels go in whichever of 10-02 and 10-07 lands second.
- **Reset script journals as SYSTEM** (nil UUID actor), as no admin is signed in on the server.
- **Web gate:** `requireAdmin` in `lib/session.ts`; the layout calls `notFound()` for `hidden`, a `SessionRefresh hidden` for a leftover session hint (a refused renewal is then a client-side 404: the page's status is 200 in that one case, the content the 404), the code screen in the guichet's frame without its menu, and reads the ideas count only once the gate is passed. The admin « réservé » state is gone (unreachable). Admin page reads map 401/403/404 to `refused` and render nothing; browser calls refresh the session once on a guichet 404 `NOT_FOUND` (the API hides an expired access token behind it) and treat a gate refusal as `signedOut` (the page refreshes into the gate).
- **QR code drawn by a small encoder in `apps/web/lib/qr-code.ts`** (byte mode, level M, no dependency, the secret never sent to an image service). Checked by decoding versions 1 to 26 with jsQR outside the repo; the test pins the fingerprints of two decoded matrices. The setup secret is asked by the browser (`POST setup` once per visit), so the QR is drawn client-side: a server render would create a secret on every render.
- **No « Guichet » link added:** no account menu lists the spaces today, so no non-admin can see one; the owner types `/admin`.
- **Admin actions on public pages** (« Retirer ce titre », « Retirer cette couverture ») need the second factor too: without it they fail with their generic error.

## Review findings


## Review findings

### Round 1 — PASS (security and bypass) — 0 P1

- [ ] P2 apps/web/app/[locale]/(admin)/admin/layout.tsx:71 — any visitor with the `signed_in` hint but no valid access token (every reader back after 15 min, or a hand-set cookie) gets HTTP 200 on /admin; AC1 « status 404 » not met — fix: always `notFound()` on the server without a valid access token; do the silent renewal in the site's `not-found.tsx` (under /admin with the hint: `refreshSession()` once, then `router.refresh()`), so the status stays 404 and an admin still gets in; test that the hint case gives notFound
- [ ] P2 apps/web/lib/title-aliases.ts:11 — `res.ok || res.status === 404` turns the admin gate's 404 into « removed » when nothing was removed — fix: 404 counts as gone only with body code `ALIAS_NOT_FOUND`; `refusedByAdminGate(res)` goes to the signed-out/refresh path, as edition-covers.ts and ideas.ts; unit test
- [ ] P3 second-factor-attempts.ts — no escalation, counter reset on restart, failures only journaled — fix: escalate the lock (24 h after 3 locks) in memory, as the spec's login-failures pattern allows; record the restart reset in Decisions
- [ ] P3 identity deletion — anonymisation keeps SecondFactor and RecoveryCode rows — fix: an AccountDeletionHook in identity deleting both, with a test
- [ ] P3 throttler before HiddenAuthenticationGuard reveals admin routes by 429 — fix: record as an accepted compromise in Decisions (global throttling protects the login) unless a skip is trivial
- [ ] P3 Human to-do — enrolment is trust-on-first-use — fix: the to-do says « immediately after deploy, before announcing the site »
- [ ] P3 apps/api/src/identity/roles.ts:104 — `isAdminOnly` brittle for `@Roles('ADMIN','ADMIN')` — fix: `roles.every(r => r === 'ADMIN')`, with a unit test
- [ ] P3 spec drift — « Guichet » link in the account menu not built — fix: mark the spec line `[~]` out of scope with the plan's reason; and book-page admin buttons map 403 SECOND_FACTOR_REQUIRED to a hint « ouvrez /admin pour saisir votre code » (fr/en)
