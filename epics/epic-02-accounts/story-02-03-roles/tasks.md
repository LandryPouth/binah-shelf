# Tasks — Story 02-03

## Status

in-progress

## Pre-Implementation

- [x] Read `RULES.md`, this story's `spec.md` and `plan.md`, the reference roles guard and specs

## Implementation

- [x] `@Roles` and `RolesGuard` in `identity/public`; the role is read from the account loaded on each guarded request (see plan `## Decisions`: changed from "in the token")
- [x] Ping endpoints; coverage test over privileged controllers
- [x] `admin:grant` / `seller:grant` scripts
- [x] Web: seller and admin layouts gate by role, full-height states

## Validation

- [x] Commands of `plan.md` green (see Result)
- [x] Reader on `/seller` and `/admin` in `cdt`, at 390 px and 1440 px

## Human to-do

- First admin, once the API runs against the target database: sign up first, then `pnpm --filter @binah/api run admin:grant <your email>`. Until email confirmation ships (02-04) the script refuses an unverified account: compare the printed line (`account <id>, created <date>, email NOT verified, role READER`) with your own sign-up: the creation date must be the minute you signed up and the role READER; only then add `--unverified`. If the date is not yours, someone registered your address first: do not grant, delete that account. On production this waits for the explicit go of epic 12.
- The grant CLI needs `DATABASE_URL` (from `apps/api/.env`) and the dev dependencies (`tsx`): run it from a checkout with dev dependencies installed, pointed at the target database, never from the pruned production image.
- Pilot sellers until epic 03 validates shops: `pnpm --filter @binah/api run seller:grant <email>`. A grant that would lower a role (an admin given `seller:grant`) is refused; add `--allow-downgrade` only when that is intended.

## Result

What changed:

- API: `Roles(...)` / `RolesGuard` / `ROLES_KEY` exported from `identity/public` (`src/identity/public/roles.ts`). `@Roles` signs in then checks the role; closed by default. `AdminModule` (`GET /v1/admin/ping`, ADMIN) and `SellerModule` (`GET /v1/seller/ping`, SELLER or ADMIN), documented in `openapi.json` with their 401/403; client regenerated.
- Script: `src/identity/scripts/grant-role.ts`, `admin:grant` / `seller:grant` in `apps/api/package.json` (run with `tsx`, `.env` loaded if present). Exit 0 granted, 1 unknown or deleted email (nothing written), 2 bad call. Logs the account id only.
- Coverage: `src/roles-coverage.spec.ts` walks every `*.controller.ts` under `src/admin` and `src/seller` and fails on any handler without `@Roles`.
- Web: `requireRole` in `lib/session.ts`; `RoleSection` / `SpaceForbidden` (`components/auth/role-section.tsx`); seller frame moved to `components/shell/seller-shell.tsx`; both layouts wrap their shell in `RoleSection`; proxy matcher covers `/seller/*` and `/admin/*`; `states.forbidden` messages.

Verify (2026-11-29, `ai-flow verify --story`): **passed**, 4 commands (typecheck, test 275 s, lint, lint:deps). Coverage: **evidence** (6 test files moved beside 18 behaviour files; no coverage report, so nothing measured). Evidence `.coding-flow/runs/2026-11-29T21-50-37-043Z-verify.json`.

Tests (new): `test/identity/roles.e2e-spec.ts` (6), `src/identity/scripts/grant-role.spec.ts` (8), `src/roles-coverage.spec.ts` (4), `__tests__/role-gate.test.tsx` (5), `__tests__/session.test.ts` (+3 for `requireRole`). `__tests__/shell.test.tsx` now renders `SellerShell` (same assertions) because the layout is the gate.

Red → green: making `RolesGuard` accept any role turned 4 of 6 e2e tests red; dropping the forbidden branch of `RoleSection` turned 2 of 5 web tests red. Both restored.

CLI on the test database: `admin:grant` on an unknown email → « No account with this email: nothing changed. », exit 1; no arguments → usage, exit 2.

Browser (`cdt`, API 8300 + web 3300 on the dev database, account `test.reader@binah.local`, reused):

- 1440 px, `/login?next=/seller` → signed in → `/seller`: h1 « Cet espace est réservé aux libraires. », label « Accès réservé · 403 », « Retour à l’accueil » → `/`, no seller navigation, reader bar present, state 621 px high in an 815 px viewport, no horizontal scroll, no console error.
- 1440 px `/admin`: « Cet espace est réservé à l’équipe Binah Shelf. ».
- 390 px `/seller/stock` and `/admin`: same states, reader tab bar, back link at 656 px (above the tab bar), state 668 px in 844 px, `scrollWidth` 390.
- `admin:grant test.reader@binah.local` → reload `/admin` → the desk « Le guichet » opens; `grant-role.ts reader test.reader@binah.local` → reload → « réservé » again. The account is back to READER.

### Rollback Notes

- Revert the merge: no schema change (the `Role` enum and column come from 02-01), no migration.
- Accounts promoted with `admin:grant` / `seller:grant` keep their role after a revert; put them back with `pnpm --filter @binah/api exec tsx src/identity/scripts/grant-role.ts reader <email>` before reverting, or with SQL `UPDATE "User" SET role = 'READER' WHERE id = '<id>'`.
