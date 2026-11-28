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

Sources: `~/dev/saas/bethl/apps/api/src/auth/{roles.guard,roles.decorator,self-or-admin.guard}.ts` and specs.

Execution mode: `STRICT`. Scout pre-step: `no`.

Avoid: real seller or admin features; any change to the shells beyond the role gate.

Validation focus: 401 vs 403, every privileged controller guarded, the script's refusal path.

## Decisions

- **Role in the token, re-read at refresh.** The access token carries the role, and the guard trusts it for its 15 minutes. Refresh re-reads the database. That costs no extra query per request, and a demotion bites within 15 min. If that delay is ever too long, switch the guard to a database read: one line.
- **The coverage test.** A unit test walks the Nest module metadata and fails if a controller under `admin/` or `seller/` lacks `@Roles`. That turns "never forget the guard" into a check.
- **No HTTP endpoint to grant a role.** Granting a role is an operator action (CLI), recorded in the logs without the email (id only).

## Test Plan

- API: Supertest e2e for criteria 1–3 and 6; a unit spec for the coverage test and the script.
- Web: Vitest for the layouts' gate.
- Browser: `cdt` for the full-height states at both widths.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | reader 403, signed-out 401 | `apps/api/test/roles.e2e-spec.ts::reader is forbidden, anonymous unauthorised` |
| 2 | admin passes both | `apps/api/test/roles.e2e-spec.ts::admin reaches admin and seller` |
| 3 | seller passes seller only | `apps/api/test/roles.e2e-spec.ts::seller reaches seller only` |
| 4 | reader on `/seller` | `apps/web/__tests__/role-gate.test.tsx`; `cdt` in `## Result` |
| 5 | `admin:grant` | `apps/api/src/identity/scripts/grant-role.spec.ts` |
| 6 | demotion bites | `apps/api/test/roles.e2e-spec.ts::demoted admin refused after refresh` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; no schema change (the role enum comes from 02-01).
