# Tasks — Story 10-07

## Status: done

## Pre-Implementation

- [x] Branch from `develop`
- [x] Read `spec.md`, `plan.md`, `identity/public/roles.ts`, `access-token.provider.ts`, `login-failures.ts`, `scripts/grant-role.ts`, `role-section.tsx`

## Implementation

- [x] Migration `admin_second_factor` with rollback
- [x] TOTP, cipher, recovery codes (red unit tests first)
- [x] `RolesGuard`: 404 for non-admins on admin-only routes, 403 `SECOND_FACTOR_REQUIRED` (red e2e first, coverage of every admin route)
- [x] `/v1/me/second-factor*` routes, limit, journal codes (red e2e first)
- [x] Reset script and its spec
- [x] Web: 404 gate, code screen, setup with QR code and recovery codes, messages fr/en
- [x] `docs/product/business-rules.md`, `.env.example` (`SECOND_FACTOR_KEY`)

## Validation

- [x] Commands of `plan.md` green, through `heavy ai-flow verify --story` (14/12, run 04-47-35)

## Acceptance Traceability

1. apps/web/__tests__/role-gate.test.tsx::anyone but a confirmed admin, signed out included, gets the site's 404: no « réservé », no login, nothing of the guichet read; apps/web/__tests__/session.test.ts::a reader, a seller and an admin whose address is not confirmed are hidden; the second factor is not asked
2. apps/api/test/identity/privileged-routes.e2e-spec.ts::the guichet hides itself: every admin-only route answers the unknown route's 404 to the signed-out, a reader, a seller and an unconfirmed ADMIN (story 10-07)
3. apps/api/test/identity/privileged-routes.e2e-spec.ts::a confirmed ADMIN without the second factor gets 403 SECOND_FACTOR_REQUIRED on every admin-only route but the second factor's own (story 10-07)
4. apps/api/test/identity/second-factor.e2e-spec.ts::first time: setup gives the secret and the otpauth URI; a wrong code does not enrol; a right one enrols, opens the desk and shows 10 recovery codes once
5. apps/api/test/identity/second-factor.e2e-spec.ts::a correct code opens the desk for 12 hours on that session only; another session still asks; the same code is refused the second time
6. apps/api/test/identity/second-factor.e2e-spec.ts::a recovery code opens the desk once, then is refused; the count left comes back; typing is forgiving
7. apps/api/test/identity/second-factor.e2e-spec.ts::5 wrong codes in 15 minutes → 429, even with the right code; the journal has the enrolment and the failures, never a code
8. apps/api/src/identity/second-factor/second-factor-secrets.spec.ts::reads SECOND_FACTOR_KEY: 32 bytes in base64; production refuses to start without it or with a short one; apps/api/src/identity/second-factor/second-factor-key.provider.spec.ts::compiling the provider in production without the key throws, so the module never starts
9. apps/api/test/identity/second-factor.e2e-spec.ts::sign-out, a password change and « Déconnecter tous les appareils » end the second factor
10. apps/api/src/identity/scripts/reset-second-factor.spec.ts::removes the factor and the recovery codes, signs out every live session, and journals it, in one transaction (review 5); apps/api/test/identity/second-factor.e2e-spec.ts::the reset script, on the real database: every session is signed out, then a fresh sign-in enrols a new secret (review 5, P2)
11. Partial: browser check (cdt, 390 and 1440 px, fr and en, 14/12), recorded in `## Result`; it predates review rounds 2–5 (setup « replaces the previous QR », setup 429, renewal reload from the 404), so the `(after: land)` cdt pass under `## Human to-do` completes it (review 6, P2).

## Human to-do

- [ ] (after: land) cdt pass on develop (run by the orchestrator, not the owner): /fr/admin with only the refresh cookie → 404 → reload → code screen; setup at 1440 px en; 390 and 1440 px.
- [ ] (before: deploy) Generate `SECOND_FACTOR_KEY` (`openssl rand -base64 32`), set it in the production API's environment, keep a copy in the password manager: the API refuses to start in production without it.
- [ ] (after: deploy) Immediately after deploy, before announcing the site, open `/admin` once, enrol the authenticator app, store the 10 recovery codes offline (the first enrolment trusts whoever opens it first).

## Result

- **API:** admin-only routes (`@Roles('ADMIN')` alone) answer the unknown route's 404 to anyone but a confirmed ADMIN, then 403 `SECOND_FACTOR_REQUIRED`; `/v1/me/second-factor` (status, setup, confirm, verify), TOTP ±1 step with replay refused, 10 hashed single-use recovery codes, 5 wrong codes / 15 min → 429, journal codes `SECOND_FACTOR_ENROLLED|VERIFIED|FAILED|RECOVERY_USED|RESET`, secret sealed with AES-256-GCM under `SECOND_FACTOR_KEY` (production refuses to start without it), password change / sign-out / revoke-others end the factor, `admin:reset-second-factor` script. OpenAPI regenerated (404 instead of 401/403 on admin-only routes).
- **Web:** `requireAdmin` + layout `notFound()`; code screen, setup (QR code from `lib/qr-code.ts`, secret, first code), recovery codes once, « Il vous reste N codes de secours »; browser calls refresh once on a guichet 404; the admin « réservé » state removed.
- **Tests run (targeted):** API e2e second-factor, privileged-routes, roles, ideas, edition-covers, shop-review, shops, title-aliases, admin-switch, account, sessions (161 passed) and the migration e2e; API unit roles-coverage, totp, secrets, attempts, session-facts, reset script; web session, session-client, session-refresh, role-gate, second-factor-gate, qr-code, admin-desk/ideas/translation, admin-nav, page-height, confirm-banner.
- **Browser check (cdt, 14/12, `binah24_browser` migrated, scratch password on the existing admin and a reader, TOTP computed in the shell):**
  - Signed out: `/fr/admin`, `/en/admin`, `/fr/admin/ideas`, `/en/admin/translation` → status 404, the site's 404 page; `GET /v1/admin/ideas` → 404 `NOT_FOUND`, same body as an unknown route, no `WWW-Authenticate`.
  - Reader: `/fr/admin` at 390 px and `/en/admin/ideas` at 1440 px → the 404 page.
  - Admin, 390 px fr: setup screen (QR code, key, six boxes), only `POST /me/second-factor/setup` fetched; a wrong code → « Code incorrect… »; the right one → the 10 codes, « J'ai noté mes codes » → the guichet.
  - New session, 1440 px en, deep link `/en/admin/ideas`: « Code from your app », the code → « Ideas » page.
  - New session, 390 px fr: a recovery code → « Il vous reste 9 codes de secours » → « Continuer » → guichet; the same recovery code in another new session → « Code incorrect ». No console error.
  - Found and fixed: the English eyebrow and setup title said « Guichet » while the bar says « Desk ».
- **Review 1 fixes:** /admin signed out is always a real 404 (the renewal moved to the 404 page, `AdminSessionRenewal`, at most once a minute); book-page title and cover removal tell the second factor asked (hint « ouvrez le guichet (/admin)… ») and a session gone apart, and a title counts as removed on a 404 only with `ALIAS_NOT_FOUND`; the third attempt lock in 24 h lasts 24 h; account deletion removes `SecondFactor` and `RecoveryCode`; `isAdminOnly` uses `every`.
- **Review 1 check (14/12, `binah24_browser`, existing admin with its scratch password, curl through the web origin; the agents' Chrome did not answer on port 9222 that hour, so no cdt pass):** `/fr/admin` and `/en/admin/ideas` signed out → 404; `signed_in` hint alone → 404; admin's hint + refresh cookie without the access token → 404 with `AdminSessionRenewal` in the page (absent from `/fr/nowhere` with the same cookies), `POST /api/v1/auth/renew` → 200, then `/fr/admin` → 200 « Code de votre application »; `DELETE /api/v1/admin/title-aliases/:id` in a session without the code → 403 `SECOND_FACTOR_REQUIRED` (the hint's case, unit-tested on the book page), signed out → 404 `NOT_FOUND`. The client side is covered by `admin-session-renewal.test.tsx` (since review 2: `window.location.reload()`).
- **Review 2 (14/12):** the renewal now runs on every 404 and reloads the whole page; proven by `session.test.ts`, `states.test.tsx` and `admin-session-renewal.test.tsx`. **Browser step still owed:** cdt cannot reach Chrome this session, so the real reload after renewal (`/fr/admin` → 404 → renew → code screen) has not been watched in a browser; do it with `binah-heavy binah-serve` on `binah24_browser` once cdt answers.
- **Rollback:** revert the merge, then run `apps/api/prisma/rollbacks/20261214150100_admin_second_factor.down.sql` in one transaction (drops `RecoveryCode`, `SecondFactor`, `Session.secondFactorAt`, and forgets the migration under its old or new name); the guichet then answers 401/403 again and `SECOND_FACTOR_KEY` is ignored.
- **Round 6 (tests/spec, PASS):** seller ping and seller sweep asserted for an ADMIN, the reset e2e enrols the new secret, the key provider's startup proven, 429 text, Test Exemption and traceability completed; verify passed (run 13-23-35).
- **Remaining risks:** the attempt lock is in memory (one API process; a restart starts the count again); a flood of calls gets 429 on an admin route where an unknown route answers 404 (accepted, plan.md Decisions); first enrolment trusts whoever opens `/admin` first after deploy (to-do: right after deploy).
