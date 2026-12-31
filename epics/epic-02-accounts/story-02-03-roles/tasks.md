# Tasks — Story 02-03

## Status

done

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

- [ ] (after: deploy) First admin, once the API runs against the target database: sign up first, then `pnpm --filter @binah/api run admin:grant <your email>`. Since 02-04 the script refuses an unconfirmed account for ADMIN and has no `--unverified` override (a bad call, exit 2): confirm your address first with the link of the sign-up email (or « Renvoyer le lien » while signed in), then run `admin:grant` again; see the Human to-do of story 02-04. If the refusal line (`Refused: account <id>, created <date>, email NOT verified, current role READER. ADMIN needs a verified email.`) shows a creation date that is not the minute you signed up, someone registered your address first: do not grant, delete that account. There is no deletion tool before 02-06; with `psql` on the target database, replacing `<id>` by the printed account id:

  ```sql
  BEGIN;
  -- The columns are TIMESTAMP(3) in UTC (as Prisma writes them): a bare now() would be read in the session's time zone.
  UPDATE "Session" SET "revokedAt" = now() AT TIME ZONE 'UTC' WHERE "userId" = '<id>' AND "revokedAt" IS NULL;
  -- `email` stays unique on deleted rows: free the address so you can sign up with it.
  UPDATE "User" SET "deletedAt" = now() AT TIME ZONE 'UTC', "updatedAt" = now() AT TIME ZONE 'UTC', email = 'deleted+' || id || '@binah.invalid' WHERE id = '<id>' AND "deletedAt" IS NULL;
  COMMIT;
  ```

  Every guard refuses the account from the next request (`deletedAt`). Then sign up yourself and run `admin:grant` again. On production this waits for the explicit go of epic 12.
  - The grant CLI needs `DATABASE_URL` (from `apps/api/.env`) and the dev dependencies (`tsx`): run it from a checkout with dev dependencies installed, pointed at the target database, never from the pruned production image.
- [x] Pilot sellers until epic 03 validates shops: `pnpm --filter @binah/api run seller:grant <email>`. A grant that would lower a role (an admin given `seller:grant`) is refused; add `--allow-downgrade` only when that is intended. Any role, `reader` included: `pnpm --filter @binah/api run role:grant <admin|seller|reader> <email> [--allow-downgrade]` (same `.env` loading; `--unverified` was removed in 02-04). — obsolete (30/12/2026): epic 03 validates shops (stories 03-01 to 03-07 are done).

## Result

What changed:

- API: `Roles(...)` / `RolesGuard` / `ROLES_KEY` exported from `identity/public` (`src/identity/public/roles.ts`). `@Roles` signs in then checks the role; closed by default. `AdminModule` (`GET /v1/admin/ping`, ADMIN) and `SellerModule` (`GET /v1/seller/ping`, SELLER or ADMIN), documented in `openapi.json` with their 401/403; client regenerated.
- Script: `src/identity/scripts/grant-role.ts`, `admin:grant` / `seller:grant` / `role:grant <role>` in `apps/api/package.json` (run with `tsx`, `.env` loaded if present). The arguments are checked before the database client is built: a bad call prints the usage and exits 2 even without `DATABASE_URL`. Exit 0 granted; 1 (nothing written) on an unknown or deleted email, an unverified email for ADMIN (02-03 had a `--unverified` override; 02-04 removed it), or a grant that lowers the role without `--allow-downgrade`; 2 on a bad call (unknown role name, `constructor`/`__proto__` included, missing or extra argument, unknown flag). Logs the account id, creation date, email status and roles (current role on a refusal, previous → new on success), never the email.
- Coverage (rewritten in review round 5): `src/roles-coverage.spec.ts` compiles `AppModule` (no init) and reads Nest's `ModulesContainer`: every registered controller, its full route path as Nest builds it (`RouterModule` module path + controller + handler, Nest's `PathsExplorer` / `RoutePathFactory`), its space by ownership (AdminModule/SellerModule down their import tree), by folder (`src/admin/**`, `src/seller/**`: exported controllers and those registered by an exported module, each registered; exported modules own their folder's space; each file yields as many controllers as `@Controller(` decorators) or by path (lowercased; a non-literal first segment held to the admin rule); exact roles per space, `AuthenticationGuard` then `RolesGuard`; no middleware bound in a space (every module's `configure()` read). `test/identity/privileged-routes.e2e-spec.ts` enumerates every route the Express adapter serves and calls each one whose first segment after `/v1` (optional `v<n>`) is `admin` or `seller`: 401 signed out, 403 as a reader; middleware mounts and random paths there never 2xx; throttler raised for that file only.
- Web: `requireRole` in `lib/session.ts`; `RoleSection` / `SpaceForbidden` (`components/auth/role-section.tsx`); seller frame moved to `components/shell/seller-shell.tsx`; both layouts wrap their shell in `RoleSection`; proxy matcher covers `/seller/*` and `/admin/*`; `states.forbidden` messages.

Verify (after review round 6, `ai-flow verify --story`): run on the final round 6 commit; its verdict, coverage line and evidence file are the latest `.coding-flow/runs/*-verify.json` (round 5: passed, with warnings for the `.dependency-cruiser.cjs` policy change, 4 commands, coverage evidence). The policy-changed warning stays: `privileged-spaces-separate` from round 2.

Tests (new, recounted after review round 6): `test/identity/roles.e2e-spec.ts` (6), `test/identity/privileged-routes.e2e-spec.ts` (6), `src/identity/scripts/grant-role.spec.ts` (22), `src/roles-coverage.spec.ts` (35, fixtures in `test/fixtures/roles-coverage/`), `__tests__/role-gate.test.tsx` (7), `__tests__/session.test.ts` (+3 for `requireRole`), `__tests__/edge.test.ts` (matcher cases for `/seller` and `/admin`), `scripts/lint-deps.test.mjs` (+2 cases for `privileged-spaces-separate`). `__tests__/shell.test.tsx` now renders `SellerShell` (same assertions) because the layout is the gate.

Red → green (redone in review round 5, 2026-11-30): making `RolesGuard` accept any role turns 4 of 6 `roles.e2e-spec.ts` tests and 1 of 2 `privileged-routes.e2e-spec.ts` tests red; dropping the forbidden branch of `RoleSection` turns 3 of 7 web tests red; an unguarded `desk` controller mounted at `admin` by `RouterModule` turns the coverage unit test and the served-routes e2e red (the round-4 static walk stayed green). All restored.

Review round 4 (plan `### Round 4`): coverage test lowercases paths, holds pattern first segments and empty path arrays to the rules, checks the guard order, closes dynamic `forwardRef` cycles (Nest-like module key, loud visit cap) and asserts real-graph ownership; `grant-role` reads roles from a `Map`. Each new test shown red without its fix (the cycle test crashed the worker out of memory), then green; mutation checks listed in the plan.

Review round 5 (plan `### Round 5`): coverage test rebuilt on Nest's registered routes plus the served-routes e2e, folder ownership, lazy database client in `grant-role`, `role:grant` script, admin 403 copy, deletion SQL in the Human to-do; mutation checks and retired self-tests listed in the plan.

Review round 6 (plan `### Round 6`): hidden controllers behind a module exported from a space folder, middleware bound in a space (unit and e2e), throttler raised in the sweep, version segment in the sweep's match, URLs built by `path-to-regexp`'s `compile()` (dev dependency of `apps/api`), UTC timestamps in the Human to-do and rollback SQL, header wording; each shown red without its fix, mutation checks listed in the plan.

CLI on the test database: `admin:grant` on an unknown email → « No account with this email: nothing changed. », exit 1; no arguments → usage, exit 2. Round 5, on the dev database: `role:grant` with no arguments → usage, exit 2; `role:grant reader nobody-round5@example.com --allow-downgrade` → « No account with this email: nothing changed. », exit 1 (`.env` loaded).

Browser (`cdt`, API 8300 + web 3300 on the dev database, account `test.reader@binah.local`, reused):

- 1440 px, `/login?next=/seller` → signed in → `/seller`: h1 « Cet espace est réservé aux libraires. », label « Accès réservé · 403 », « Retour à l’accueil » → `/`, no seller navigation, reader bar present, state 621 px high in an 815 px viewport, no horizontal scroll, no console error.
- 1440 px `/admin`: « Cet espace est réservé à l’équipe Binah Shelf. ».
- 390 px `/seller/stock` and `/admin`: same states, reader tab bar, back link at 656 px (above the tab bar), state 668 px in 844 px, `scrollWidth` 390.
- `admin:grant test.reader@binah.local` → reload `/admin` → the desk « Le guichet » opens; `grant-role.ts reader test.reader@binah.local` (since review round 2 this downgrade needs `--allow-downgrade`; since round 5, `role:grant reader <email> --allow-downgrade`) → reload → « réservé » again. The account is back to READER.

### Rollback Notes

- Revert the merge: no schema change (the `Role` enum and column come from 02-01), no migration.
- Accounts promoted with `admin:grant` / `seller:grant` keep their role after a revert; put them back with `pnpm --filter @binah/api run role:grant reader <email> --allow-downgrade` (loads `apps/api/.env`, like `admin:grant`) before reverting, or with SQL `UPDATE "User" SET role = 'READER', "updatedAt" = now() AT TIME ZONE 'UTC' WHERE id = '<id>'` (UTC, as Prisma writes `TIMESTAMP(3)`).
