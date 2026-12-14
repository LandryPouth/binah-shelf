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

## Review findings

