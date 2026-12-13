# Plan — Story 13-03

## Implementation Context

Likely files: migration (`User.termsAcceptedAt`, `termsVersion`), `packages/shared/src/terms.ts`, `apps/api/src/identity/{sign-up,oauth,terms}.*` (+ specs), a global guard `TermsAcceptedGuard` (allow-list: acceptance, sign-out, `GET /v1/me`), `apps/api/test/terms.e2e-spec.ts`; web: `apps/web/app/[locale]/legal/*`, `components/legal/*`, the sign-up form, the acceptance dialog, the footer, `apps/web/lib/publisher.ts`, fr/en keys; `docs/legal/*`; `apps/api/src/legal-register.spec.ts`.

Execution mode: `STRICT` (sign-up for three providers, a global guard). Scout: no.

Avoid: changing the OAuth providers' flows beyond the acceptance step; the session format.

## Decisions

- One global guard rather than per-route checks, with an explicit allow-list and a test that lists every route under it (pattern of `roles-coverage.spec.ts`).

## Security Questions (for the STRICT review)

- Can a Google/Facebook account act (cart, order, sell) before accepting? Is the allow-list minimal?
- Can the version be set by the client?

## Test Plan

Unit (terms version), e2e (three sign-up paths, version bump, guard coverage), web tests, browser 390/1440 fr/en.

## Acceptance Traceability

(filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; the guard is removed with the code, the columns are nullable.
