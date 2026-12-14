# Tasks — Story 10-07

## Status: in-progress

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

- [ ] Commands of `plan.md` green, through `heavy ai-flow verify --story`

## Acceptance Traceability

1. apps/web/__tests__/role-gate.test.tsx::anyone but a confirmed admin, signed out included, gets the site's 404: no « réservé », no login, nothing of the guichet read
2. apps/api/test/identity/privileged-routes.e2e-spec.ts::the guichet hides itself: every admin-only route answers the unknown route's 404 to the signed-out, a reader, a seller and an unconfirmed ADMIN (story 10-07)
3. apps/api/test/identity/privileged-routes.e2e-spec.ts::a confirmed ADMIN without the second factor gets 403 SECOND_FACTOR_REQUIRED on every admin-only route but the second factor's own (story 10-07)
4. apps/api/test/identity/second-factor.e2e-spec.ts::first time: setup gives the secret and the otpauth URI; a wrong code does not enrol; a right one enrols, opens the desk and shows 10 recovery codes once
5. apps/api/test/identity/second-factor.e2e-spec.ts::a correct code opens the desk for 12 hours on that session only; another session still asks; the same code is refused the second time
6. apps/api/test/identity/second-factor.e2e-spec.ts::a recovery code opens the desk once, then is refused; the count left comes back; typing is forgiving
7. apps/api/test/identity/second-factor.e2e-spec.ts::5 wrong codes in 15 minutes → 429, even with the right code; the journal has the enrolment and the failures, never a code
8. apps/api/src/identity/second-factor/second-factor-secrets.spec.ts::reads SECOND_FACTOR_KEY: 32 bytes in base64; production refuses to start without it or with a short one
9. apps/api/test/identity/second-factor.e2e-spec.ts::sign-out, a password change and « Déconnecter tous les appareils » end the second factor
10. apps/api/src/identity/scripts/reset-second-factor.spec.ts::removes the factor and the recovery codes, ends the second factor of every session, and journals it, in one transaction
11. Browser check (cdt), recorded in `## Result`.

## Human to-do

- [ ] (before: deploy) Generate `SECOND_FACTOR_KEY` (`openssl rand -base64 32`), set it in the production API's environment, keep a copy in the password manager: the API refuses to start in production without it.
- [ ] (after: deploy) Open `/admin` once, enrol the authenticator app, store the 10 recovery codes offline.
