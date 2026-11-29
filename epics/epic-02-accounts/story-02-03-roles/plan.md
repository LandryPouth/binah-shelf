# Plan — Story 02-03

## Implementation Context

Likely files:
- `apps/api/src/identity/public/{roles.decorator,roles.guard}.ts`;
- `apps/api/src/identity/scripts/grant-role.ts` (+ `package.json` scripts);
- `apps/api/src/{admin,seller}/ping.controller.ts`;
- `apps/api/test/roles.e2e-spec.ts`;
- `apps/api/src/identity/roles-coverage.spec.ts`;
- `apps/web/app/(seller)/seller/layout.tsx`, `apps/web/app/(admin)/admin/layout.tsx`;
- `apps/web/lib/session.ts`;
- `apps/web/messages/fr.json`.

Sources: the reference project's `apps/api/src/auth/{roles.guard,roles.decorator,self-or-admin.guard}.ts` and specs (outside this repository).

Execution mode: `STRICT`. Scout pre-step: `no`.

Avoid: real seller or admin features; any change to the shells beyond the role gate.

Validation focus: 401 vs 403, every privileged controller guarded, the script's refusal path.

## Decisions

- **Role read from the database on every guarded request** (changed during implementation, 2026-11-29). The plan said "role in the token, re-read at refresh", but `AccessTokenCookieProvider` (02-01/02-02) already loads the account from the database on every guarded request, to refuse a deleted one. `RolesGuard` reads the role from that account, so the token's claims are never trusted for the role: a promotion or a demotion bites on the very next request, not within 15 min, at no extra query. Criterion 6 is met with margin.
- **`@Roles(...)` signs in first.** It applies `UseGuards(AuthenticationGuard, RolesGuard)` itself, plus the 401/403 OpenAPI responses, so a route can never carry the role check without the sign-in (401 signed out, 403 without the role). `RolesGuard` is closed by default: no `@Roles` metadata answers 403.
- **Own guard, not `@nestjs/authorization`.** That package (already a dependency) is policy-based (`@Can`, per-resource policies): right for "this seller owns this listing" in epics 03–05, heavy for a role list. A 20-line guard is the whole need here.
- **`RolePingDto` shared** by the two ping controllers (seller imports it from admin): both are throwaway proofs, replaced by epics 03 and 10.
- **Web gate: `RoleSection`**, the seller/admin twin of `PrivateSection` (02-02): allowed → the space's own shell; signed in without the role → `SpaceForbidden`, the `EmptyState` page state (board Etats, level 1, books art) inside the *reader's* frame, so the seller navigation is never rendered and the reader keeps a way around; signed out → `SessionRefresh` or `/login?next=…` (same as `requireSession`). The seller shell moved to `components/shell/seller-shell.tsx` so the layout is only the gate. The proxy matcher now covers `/seller` and `/admin` so `next` keeps the exact page.
- **Copy for the 403 state** (« Accès réservé · 403 », « Cet espace est réservé aux libraires. » / « … à l’équipe Binah Shelf. ») is not on a board: the Etats board has no 403. Written in the board's voice, through `states.forbidden` in `fr.json`.
- **The coverage test.** A unit test walks the Nest module metadata and fails if a controller under `admin/` or `seller/` lacks `@Roles`. That turns "never forget the guard" into a check.
- **No HTTP endpoint to grant a role.** Granting a role is an operator action (CLI), recorded in the logs without the email (id only).

## Security Questions

- **Who may perform this action, and where is that enforced server-side?** `GET /v1/admin/ping`: `ADMIN`; `GET /v1/seller/ping`: `SELLER` or `ADMIN`. Enforced by `@Roles` (`apps/api/src/identity/public/roles.ts`), which runs `AuthenticationGuard` then `RolesGuard` on the controller. The web layouts' check is UX only. Granting a role has no HTTP surface: only `grant-role` run by an operator with database access.
- **What input is hostile, and where is it validated?** The access cookie (verified JWT, then the account re-read, deleted ones refused, in `AccessTokenCookieProvider`); the role is taken from the database row, never from the token or the request. The script's arguments: role from a fixed table (`admin|seller|reader`), email trimmed and lowercased, unknown or deleted account → exit 1, nothing written.
- **What private data could leak?** The ping answers only the caller's own role. The 403 body is the generic `FORBIDDEN` envelope: it does not say which role is needed. The script logs the account id, never the email. The 403 page shows only the signed-in user's own name in the reader bar.
- **What proves the boundary holds?** `test/identity/roles.e2e-spec.ts` (401/403/200 per role, promotion and demotion on the next request, deleted account), mutation-checked: making `RolesGuard` accept any role turns 4 of its 6 tests red. `src/roles-coverage.spec.ts` fails on any `admin/` or `seller/` controller handler without `@Roles` (and is itself tested on a forgetful controller). Web: `__tests__/role-gate.test.tsx`, mutation-checked (dropping the forbidden branch turns 2 red).

## Test Plan

- API: Supertest e2e for criteria 1–3 and 6; a unit spec for the coverage test and the script.
- Web: Vitest for the layouts' gate.
- Browser: `cdt` for the full-height states at both widths.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | reader 403, signed-out 401 | `apps/api/test/identity/roles.e2e-spec.ts::reader is forbidden, anonymous unauthorised` |
| 2 | admin passes both | `apps/api/test/identity/roles.e2e-spec.ts::admin reaches admin and seller` |
| 3 | seller passes seller only | `apps/api/test/identity/roles.e2e-spec.ts::seller reaches seller only` |
| 4 | reader on `/seller` | `apps/web/__tests__/role-gate.test.tsx`; `cdt` in `## Result` |
| 5 | `admin:grant` | `apps/api/src/identity/scripts/grant-role.spec.ts` (refusal, exit codes, no email in logs); `apps/api/test/identity/roles.e2e-spec.ts::admin:grant opens the admin space at the next request, and refuses an unknown email` |
| 6 | demotion bites | `apps/api/test/identity/roles.e2e-spec.ts::demoted admin refused after refresh, and already on the next request` |
| edge | every privileged controller guarded | `apps/api/src/roles-coverage.spec.ts` |
| edge | deleted account refused | `apps/api/test/identity/roles.e2e-spec.ts::a deleted account is refused by the role guard, even with a valid token` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; no schema change (the role enum comes from 02-01).
