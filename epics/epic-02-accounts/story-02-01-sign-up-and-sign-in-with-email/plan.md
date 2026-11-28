# Plan — Story 02-01

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` and a new migration;
- `apps/api/src/identity/{identity.module,auth.controller,auth.service,password,tokens,session.repository}.ts`;
- `apps/api/src/identity/public/{jwt-auth.guard,current-user.decorator,session-user}.ts`;
- `apps/api/src/identity/dto/`;
- `apps/api/test/auth.e2e-spec.ts`;
- `.dependency-cruiser.cjs`;
- `apps/web/next.config.*` (rewrite);
- `apps/web/lib/api.ts` (forward cookies);
- `apps/web/lib/session.ts` (server: `getSessionUser()` through `/v1/auth/me`);
- `apps/web/app/(reader)/{login,signup}/page.tsx` and a shared `auth-forms.tsx`;
- `apps/web/messages/fr.json`;
- `packages/ui/src/components/top-nav.tsx` (avatar initial);
- `apps/api/openapi.json` and the client types (regenerated).

Sources: `~/dev/saas/bethl/apps/api/src/auth/{auth.service,auth.controller,password.util,jwt.strategy,auth.timing.spec}.ts`.

Execution mode: `STRICT`. Scout pre-step: `no`.

Avoid: Bethl's socket tokens, agency roles and account-status flows; changing the error body or the logger.

Validation focus:
- timing-safe login (no enumeration);
- cookies flags;
- `next` redirect validation;
- redaction of email and password;
- the boundary rule;
- the virtual keyboard on Android.

## Decisions

- **Sessions in httpOnly cookies, through a same-origin rewrite.** Cookies set by the API on `/api/v1/*` of the web origin are first-party. That avoids Bethl's `SameSite=None` cross-site cookies, and the page never holds a token. The rewrite is the assumption this story tests.
- **Access tokens are short, refresh tokens rotate.** The access JWT lasts 15 min. The refresh token is opaque, stored hashed per `Session` row, so the account page (02-06) can list and revoke devices. Rotation and reuse detection come in 02-02.
- **Login timing.** An unknown email still runs one hash verification against a fixed dummy hash (Bethl `auth.timing.spec`).
- **Roles.** `role` is a single enum on `User` (`READER`, `SELLER`, `ADMIN`): rule C3 names three roles and no one holds two at once. A seller still reads and buys.

## Test Plan

- API: Supertest e2e on the real test database, for each API criterion. Unit specs for the password hashing and the `next` path check.
- Web: Vitest for the forms (validation messages, `next` handling).
- Rendering: `cdt` at 390 and 1440 px, then the Android emulator for the keyboard.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | sign-up creates a hashed user, sets the cookies | `apps/api/test/auth.e2e-spec.ts::register: hashed password, httpOnly cookies` |
| 2 | sign-in, `/me` | `apps/api/test/auth.e2e-spec.ts::login then me` |
| 3 | no enumeration | `apps/api/test/auth.e2e-spec.ts::unknown email and wrong password answer alike`; `apps/api/src/identity/auth.timing.spec.ts` |
| 4 | email taken | `apps/api/test/auth.e2e-spec.ts::409 EMAIL_TAKEN` |
| 5 | short password | `apps/api/test/auth.e2e-spec.ts::400 naming password`; `apps/web/__tests__/auth-forms.test.tsx` |
| 6 | throttling | `apps/api/test/auth.e2e-spec.ts::429 after five failures` |
| 7 | tokens never readable | `apps/api/test/auth.e2e-spec.ts::no token in bodies, cookies httpOnly` |
| 8 | `next` stays on site | `apps/web/__tests__/safe-next.test.ts` |
| 9 | no email or password in logs | `apps/api/test/auth.e2e-spec.ts::credentials never logged` |
| 10 | boards at both widths, keyboard | `cdt` + emulator check, recorded in `## Result` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge. The migration only adds `User` and `Session`; drop them with the down script written alongside.
