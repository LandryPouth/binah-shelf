# Plan — Story 02-03

## Implementation Context

Likely files:
- `apps/api/src/identity/public/roles.ts` (`Roles`, `RolesGuard`);
- `apps/api/src/identity/scripts/grant-role.ts` (+ `package.json` scripts);
- `apps/api/src/{admin,seller}/ping.controller.ts`;
- `apps/api/test/identity/roles.e2e-spec.ts`;
- `apps/api/src/roles-coverage.spec.ts`;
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
- **The coverage test** (reworked in review round 1). A unit test walks the module graph Nest registers from `AppModule` (module metadata, every module, no folder or file-name filter) and checks every handler, inherited ones included, of any controller declared in `AdminModule`/`SellerModule` (or a module they import) or whose controller or handler path falls in `admin`/`seller` (lowercased, as Nest routes are case-insensitive; a first segment with pattern syntax, `:x`, `*x`, `{…}`, is held to the admin rule): roles resolve to exactly `ADMIN` on admin routes and to a subset of `SELLER, ADMIN` on seller routes, and the handler carries `AuthenticationGuard` then `RolesGuard`. Modules are keyed like Nest's module token, so a cycle of `forwardRef(() => X.register())` closes; a visit cap fails loudly otherwise. Self-tests prove each of these (see Review findings).
- **No HTTP endpoint to grant a role.** Granting a role is an operator action (CLI). The script prints the account id, creation date, email status and roles (current on a refusal, previous → new on success) on the operator's terminal only (stdout), never the email; no audit row or application log is kept yet (epic 10 adds the audit trail).
- **ADMIN needs a verified email** (review round 1). Anyone can sign up first with the operator's address while email confirmation (02-04) is not shipped, and a grant matched on the email alone would hand them the desk. `admin:grant` refuses an account whose `emailVerifiedAt` is null unless `--unverified` is passed, after the operator checked the printed creation date. 02-04 carries the follow-up (require a verified email in `@Roles('ADMIN')`).
- **Sell links stay, the seller 403 says what is coming** (review round 1). « Vendre », « Ouvrir une boutique » (footer, sign-up form) lead a reader to the seller 403 until epic 03 replaces that wall with the shop sign-up. The state adds « L’ouverture des boutiques en ligne arrive bientôt. »; no link to a placeholder page (`/help` is still empty).
- **The layout gate is UX; the page segment still renders** (review round 1). Next renders a page apart from its layout, so a page under a refused layout still runs and its output reaches the RSC payload, even if not the HTML. Rule added to `RULES.md`: a seller or admin page shows only data fetched with the visitor's cookies from `@Roles` routes, or calls `requireRole` itself. Both seller and admin layouts set `robots: noindex`.
- **Accepted risk: an access token outlives sign-out up to 15 min, admins included** (review round 1). `AccessTokenCookieProvider` re-reads the account but not the session's `revokedAt` (02-02's choice for readers). A stolen admin access cookie keeps working until it expires. Revisit in epic 10 (check the session by its `sid` on `@Roles('ADMIN')` routes) before real admin actions ship.

## Review findings

### Round 1 (fresh reviewers, 2026-11-29)

Security and authorization: **PASS**, no P1.
- P2 coverage test scoped by folder and file name, not by the registered routes; misses inherited handlers and privileged paths elsewhere → fixed (module graph walk).
- P2 `admin:grant` can promote an account whose email was never proven → fixed (`--unverified` override; dependency noted in 02-04).
- P3 a handler can widen the class roles; the test only checked "non-empty" → fixed (exact roles per space).
- P3 the layout gate can be bypassed by partial rendering → documented, rule in `RULES.md`.
- P3 an access token survives sign-out up to 15 min, now with admin power → accepted risk (Decisions).
- P3 the 403 answers HTTP 200 and `/seller` is indexable → `robots: noindex` on the seller layout; 200 kept.
- P3 "recorded in the logs" overclaims → reworded (stdout only).

Tests, spec and UI: **PASS**, no P1.
- P2 proxy matcher change untested → fixed (`edge.test.ts` positives and negatives).
- P2 every sell link ends on the 403 wall → decision, the seller state says shop opening is coming.
- P2 the layout gate does not stop the page from rendering; comments overclaim → reworded, rule in `RULES.md`.
- P3 the coverage test checks metadata, not guards → fixed (guards asserted).
- P3 admin allowed path and reader on `/admin` untested → tests added.
- P3 a seller on `/admin` loses the seller navigation → accepted (the 403 sits in the reader's frame, as for readers).
- P3 Likely-files paths stale → fixed. Human to-do missing the CLI's needs → added.

### Round 2 (fresh confirmation reviewer, 2026-11-29)

Verdict PASS, no P1 or P2: every Round 1 fix checked in the code. At the user's request (« fais tous les points, même les mineurs ») every P3 is fixed, not left as a follow-up:

- P3 controllers of sub-modules imported by `SellerModule`/`AdminModule` are not given the space by the coverage test → fixed (`registeredControllers` carries the owning space down the import tree; self-test with a fake seller module importing an unguarded `@Controller('orders')`).
- P3 `forwardRef` and promised dynamic imports are not walked → fixed (`resolveImport` unwraps both; self-test with an unguarded admin controller behind `forwardRef` and a seller one behind a promise).
- P3 every ADMIN grant needs `--unverified` and a manual date check until 02-04 → fixed as far as this story can: refusal and success lines print the account id, creation date, verified status and current role; the Human to-do says exactly what to compare. The 02-04 dependency line stays.
- P3 `seller:grant` on an admin demotes silently → fixed (a grant that lowers the role is refused unless `--allow-downgrade`; every line prints previous → new role; unit and e2e tests).
- P3 `seller/` imports `RolePingDto` from `admin/` → fixed (DTO moved to `identity/public`; dependency-cruiser rule `privileged-spaces-separate` forbids admin ↔ seller imports, red on the old import, green after the move).
- P3 the coverage test over-reports a base handler overridden without a route → fixed (the most-derived definition decides, as in Nest's scanner; self-test). The guard requirement on real routes is unchanged.

Mutation check: removing the space inheritance and the `forwardRef` unwrap turns the two new self-tests red.

### Round 3 (fresh confirmation reviewer on the Round 2 fixes, 2026-11-30)

Verdict PASS, one P2 and three P3s, all fixed:

- P2 the coverage walk keyed modules by class, so a second dynamic form of the same class (or `X.register()` after a static `X`) had its extra controllers skipped → fixed (keyed by import entry like Nest; self-tests for both shapes, red when keyed by class).
- P3 a module imported by both spaces was held to the first space reached → fixed (a module reached from a stricter space is walked again, admin wins; self-test in both import orders, red without the revisit).
- P3 `docs/architecture.md` new bullet split the Prisma bullet → fixed (bullet rejoined, admin ↔ seller line after it).
- P3 the grant success line ended with the old role, read as the new one; the admin ↔ seller rule had no scripted test → fixed (success line: previous → new role, id, creation date, email status; refusals say « current role »; `scripts/lint-deps.test.mjs` fails on seller → admin and admin → seller fixtures, naming `privileged-spaces-separate`).

### Round 4 (fresh reviewer, 2026-11-30)

One P2 and six P3s, all fixed (test first, each shown red without its fix):

- P2 path match was case-sensitive while Nest routes are not (`@Controller('Seller')` serves `/v1/seller/…`) → fixed (`paths` lowercases; self-test: `Seller` and `ADMIN/export` without `@Roles` reported, `@Roles('SELLER','ADMIN') @Controller('Seller/Orders')` accepted under the seller rule).
- P3 literal prefix match missed pattern syntax and `@Get([])` → fixed (a first segment that is not a plain literal, `:space/ping`, `*rest`, `{:space}/ping`, `{admin}`, `@Controller(':space')`, is held to the admin rule; an empty path array is checked as the bare path; limit written in the spec header).
- P3 guard order not checked → fixed (`RolesGuard` before `AuthenticationGuard` in the class-then-handler list is reported; self-test: class `@UseGuards(RolesGuard)` + handler `@UseGuards(AuthenticationGuard)`).
- P3 a cycle of dynamic `forwardRef(() => X.register())` recursed forever (each call a new object) → fixed (`moduleKey`: class plus serialised metadata, classes and promises by identity, functions by source, like Nest's deep-hashed module token; `MAX_VISITS` cap throws loudly). Self-test A → forwardRef(B.register()) → forwardRef(A.register()) terminates and reports both controllers; before the fix the worker died out of memory.
- P3 `GRANTABLE` plain object let `constructor`/`__proto__`/`toString` pass as a role (exit 0, a function written as the role) → fixed (`Map`; four bad-call cases, exit 2).
- P3 stale lines in `tasks.md` (exit codes and logging, coverage walk description, test counts, rollback and browser proof without `--allow-downgrade`, Human to-do refusal line) and in this plan (coverage decision, script logging, input validation) → fixed.
- P3 the real graph's ownership was proven only by synthetic modules → fixed (assertion over `AppModule`: `AdminPingController` space `admin`, `SellerPingController` space `seller`, from ownership alone).

Mutation checks (each restored): no lowercasing → the case test red; pattern segment not privileged → 5 tests red; empty array dropped → 1 red; order check removed → 1 red; module keyed by entry object → the cycle test red on the visit cap; `OWNER_MODULES` emptied → the real-graph ownership test red; `GRANTABLE` as an object → 4 bad-call cases red.

## Security Questions

- **Who may perform this action, and where is that enforced server-side?** `GET /v1/admin/ping`: `ADMIN`; `GET /v1/seller/ping`: `SELLER` or `ADMIN`. Enforced by `@Roles` (`apps/api/src/identity/public/roles.ts`), which runs `AuthenticationGuard` then `RolesGuard` on the controller. The web layouts' check is UX only. Granting a role has no HTTP surface: only `grant-role` run by an operator with database access.
- **What input is hostile, and where is it validated?** The access cookie (verified JWT, then the account re-read, deleted ones refused, in `AccessTokenCookieProvider`); the role is taken from the database row, never from the token or the request. The script's arguments: role from a fixed `Map` (`admin|seller|reader`; `constructor`, `__proto__` and other `Object.prototype` names are a bad call, exit 2), email trimmed and lowercased; unknown or deleted account, unverified email for ADMIN, or a refused downgrade → exit 1, nothing written.
- **What private data could leak?** The ping answers only the caller's own role. The 403 body is the generic `FORBIDDEN` envelope: it does not say which role is needed. The script logs the account id, creation date, email status and roles, never the email. The 403 page shows only the signed-in user's own name in the reader bar.
- **What proves the boundary holds?** `test/identity/roles.e2e-spec.ts` (401/403/200 per role, promotion and demotion on the next request, deleted account), mutation-checked: making `RolesGuard` accept any role turns 4 of its 6 tests red. `src/roles-coverage.spec.ts` walks every registered controller and fails on a privileged handler without the exact roles and both guards (mutation-checked: widening the seller ping to `READER` turns it red). `grant-role.spec.ts` proves ADMIN is refused on an unverified email. Web: `__tests__/role-gate.test.tsx`, mutation-checked (dropping the forbidden branch turns 2 red); `__tests__/edge.test.ts` proves the proxy covers `/seller` and `/admin` (mutation-checked: dropping them from the matcher turns it red).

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
