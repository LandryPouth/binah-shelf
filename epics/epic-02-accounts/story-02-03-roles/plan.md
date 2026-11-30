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
- **`RolePingDto` shared** by the two ping controllers: it lives in `identity/public` and each space imports it from there (review round 2). `admin/` ↔ `seller/` imports are forbidden (dependency-cruiser rule `privileged-spaces-separate`). Both pings are throwaway proofs, replaced by epics 03 and 10.
- **Web gate: `RoleSection`**, the seller/admin twin of `PrivateSection` (02-02): allowed → the space's own shell; signed in without the role → `SpaceForbidden`, the `EmptyState` page state (board Etats, level 1, books art) inside the *reader's* frame, so the seller navigation is never rendered and the reader keeps a way around; signed out → `SessionRefresh` or `/login?next=…` (same as `requireSession`). The seller shell moved to `components/shell/seller-shell.tsx` so the layout is only the gate. The proxy matcher now covers `/seller` and `/admin` so `next` keeps the exact page.
- **Copy for the 403 state** (« Accès réservé · 403 », « Cet espace est réservé aux libraires. » / « … à l’équipe Binah Shelf. ») is not on a board: the Etats board has no 403. Written in the board's voice, through `states.forbidden` in `fr.json`.
- **The coverage test reads what Nest registers** (review round 5, replacing the static module walk of rounds 1–4). Two layers:
  - `src/roles-coverage.spec.ts` compiles `AppModule` with `Test.createTestingModule` (no `init()`: no `onModuleInit`, no database connection; a self-test proves it) and reads its `ModulesContainer`. Every module gives its controllers; each handler's full path is built as Nest's `RoutesResolver` builds it, with Nest's own `PathsExplorer` and `RoutePathFactory`: the `RouterModule` module path (`MODULE_PATH` + the container's `applicationId`, then the bare key), then the controller path, then the handler path (inherited handlers count; the most-derived definition decides). A route belongs to a space by ownership (AdminModule/SellerModule and the modules down their resolved import tree, a global module only when a space module imports it by name since Nest binds globals to every module; the stricter space wins), by folder (controller classes exported from `src/admin/**` or `src/seller/**`, or registered by a module class exported from there, each of which must be registered; those exported modules are owners of their folder's space too, and each file must yield as many controllers as it has `@Controller(` decorators, review round 6), or by path (first segment lowercased; a non-literal first segment `:x`, `*x`, `{…}` is held to the admin rule; an empty path array checked as the bare path). Rules: exactly `ADMIN` on admin routes, a subset of `SELLER, ADMIN` on seller routes, `AuthenticationGuard` then `RolesGuard` in the class-then-handler guard list. Middleware runs before guards (review round 6): every module's `configure()` runs on a recording consumer, each `forRoutes` target is mapped by Nest's `RoutesMapper` (module paths included), and a binding in a space (by path, by the space of the controller it names, or at the root `/`, which `use()` mounts over every path) fails unless listed in `ALLOWED_MIDDLEWARE` (empty).
  - `test/identity/privileged-routes.e2e-spec.ts` boots the app as in production (`configureApp`: `/v1` prefix), enumerates every route the Express 5 adapter serves (`app.router.stack`, layers with a `route`), and calls each route whose first segment after the `/v1` global prefix (and an optional `v<n>` segment, should URI versioning be enabled) is `admin` or `seller` (case-insensitive; URLs built by `path-to-regexp`'s `compile()`, every parameter `x`) without a cookie (401) and with a reader's cookie (403). Round 6 adds: every middleware mount in a space (router layers without a route, by `rawPath`) and random `/v1/{admin,seller}/<uuid>[/<uuid>]` paths, which must answer 401/404 signed out and 403/404 to a reader, never 2xx; and the global throttler raised for this file only (`THROTTLE_LIMIT`, restored after the app module loads), since the sweep grows with every privileged route. Limits: a route whose first segment after `/v1` is a parameter is left to the unit layer (the admin rule); a middleware mounted at `/` outside the modules (`app.use` in `configureApp`) that answers on some paths only, or a handler set on the raw HTTP server, is seen by neither layer, except where the random paths hit it.
  Throwaway graphs in self-tests stub the `AuthenticationGuard` instance (`overrideGuard`), since they have no authentication registry; the guard metadata the check reads is untouched.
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

### Round 5 (fresh reviewer, 2026-11-30)

One P2 and nine P3s, all fixed (test first, each shown red without its fix, then green):

- P2-1 + P3-1 `RouterModule.register([{ path: 'admin', module: X }])` sets module paths at runtime, invisible to the static walk: an unguarded `@Controller('desk')` in a module mounted at `admin` is served at `/v1/admin/desk` and the test passed → fixed by replacing the static scanner (`resolveImport`, `moduleKey`, `MAX_VISITS`, ~100 lines) with what Nest registers: `ModulesContainer` of the compiled `AppModule`, module path from `MODULE_PATH` + `applicationId`, Nest's `PathsExplorer` and `RoutePathFactory`; plus an e2e over every route the Express adapter serves (Decisions). Proof: with a temporary `DeskModule` mounted at `admin` in `AppModule`, the round-4 spec stayed green (25/25), the new unit test reported `DeskController.list: no @Roles`, the e2e reported `GET /v1/admin/desk: 200 / 200` instead of `401 / 403`.
- P3-2 the spec edge case "every controller under `admin/` and `seller/` declares `@Roles`" was not what the test checked → implemented: folder is a third ownership source (exported classes with Nest controller metadata under `src/{admin,seller}/**`), each must be registered (`unregistered` helper) and is held to its folder space. Proof: an unregistered `src/seller/zz-stock.controller.ts` turned the folder test red; registered in a neutral module at a neutral path, `StockController.list: no @Roles`.
- P3-3 the rollback command lacked `.env` loading → `role:grant` script (`pnpm --filter @binah/api run role:grant reader <email> --allow-downgrade`), same loading as `admin:grant`. Run with no arguments: usage, exit 2; on an unknown email: « No account with this email: nothing changed. », exit 1.
- P3-4 `grant-role.ts` built `PrismaService` before validating argv → `main` takes a factory, called only for a valid call. Tests: the factory is not called on a bad call; the script run without `DATABASE_URL` prints the usage and exits 2. Red with the old eager entry (the subprocess test) and with the factory called before validation (both tests).
- P3-5 the `RolePingDto` decision said seller imports it from admin → reworded (lives in `identity/public`).
- P3-6 "2 of 5 web tests red" stale → mutation redone: dropping the forbidden branch of `RoleSection` turns 3 of 7 red. Every count in `tasks.md` Result rechecked.
- P3-7 `Registered.module` dead field → gone with the rewrite (`Route` carries only what `violations` reads).
- P3-8 the admin 403 said « demandez à un administrateur » though no admin can grant → « Si vous faites partie de l’équipe, demandez à l’équipe technique de Binah Shelf de vous l’ouvrir. »; `role-gate.test.tsx` asserts it (red on the old copy).
- P3-9 Human to-do "delete that account" had no tool → exact SQL given (sessions revoked, `deletedAt` set, the address freed since `email` stays unique), checked against `schema.prisma`.

Self-tests re-expressed against the new mechanism (throwaway modules compiled by `Test.createTestingModule`): forgotten `@Roles`, admin widened to `READER`, seller opened to `READER` (new: the seller-widening branch had survived a mutation), metadata without guards, inherited handler, override hiding the base route, sub-module of a seller module, stricter space for a shared module (both orders), case `Seller`, pattern first segments, parameter controller path, empty path arrays, guard order, guarded and neutral controllers accepted, admin-owned controller at a neutral path. New: `RouterModule` mount `admin` → unguarded `desk` reported, `RouterModule` children (`Seller/orders`), a parameter module path, global modules followed only when imported by name (static and dynamic `imports`), folder space, unregistered folder controller, compile runs no `onModuleInit`. Kept: one test proving `forwardRef`, promised and `forwardRef(() => X.register())` registrations are covered, since Nest resolves them.

Retired, because the scanner they tested no longer exists (not a weakening: Nest's own scanner now does that work and the e2e checks the served result): the dynamic `forwardRef` cycle test (`moduleKey`, `MAX_VISITS`), "every dynamic form of the same module class" and "`X.register()` after a static `X`" (module keying), and `resolveImport` unwrapping beyond the one Nest-resolution test above.

Mutation checks on the new spec (each restored): no module path → 3 red (RouterModule mount, children, parameter module path); module path read without the `applicationId` key → the same 3 red; no ownership down imports → 5 red; globals always followed → 1 red; dynamic `imports` not read → 1 red; no stricter revisit → 1 red (seller first); no folder space → 1 red; unregistered ignored → 1 red; no lowercasing → 1 red; pattern segment not privileged → 5 red; no bare path → 1 red; no guard-order check → 1 red; no guard check → 1 red; seller widening unchecked → 1 red; `init()` after compile → the no-`onModuleInit` test red.

### Round 6 (fresh reviewer, 2026-11-30)

One P2 and six P3s, all fixed (test first, each shown red without its fix, then green):

- P2-1 `folderControllers` collected exported controllers only, and ownership started only from AdminModule/SellerModule: a non-exported `@Controller('desk')` in `src/admin/desk.module.ts`, registered by an exported `DeskModule` imported from `AppModule`, served `GET /v1/desk/users` unguarded with the spec green → `folderScan()` also collects module classes exported from the space folders (`Reflect.hasOwnMetadata` of the `controllers` / `imports` / `providers` / `exports` keys), treats them as owners of the folder's space in `ownership()`, adds the controllers they register to the folder controllers, and counts the `@Controller(` decorators of each file against the controllers declared in it that the scan reached (`unreached`, asserted empty on the real tree). Self-tests on fixtures `apps/api/test/fixtures/roles-coverage/admin/` with exactly that shape (`desk.module.ts`) and a controller reachable only through a function (`hidden.ts`). Proof: with that `desk.module.ts` in `src/admin/` and `DeskModule` in `AppModule`, the round-5 spec stayed green (30/30) and the new one reported `DeskController.list: no @Roles`.
- P3-1 middleware-served routes were invisible → unit: every module's `configure()` read on a recording consumer, `forRoutes` targets mapped by Nest's `RoutesMapper`, a binding in a space fails unless allow-listed (Decisions); e2e: middleware layers' `rawPath` in a space and random `/v1/admin/<uuid>`, `/v1/seller/<uuid>` (one and two segments) called, 401/404 signed out, 403/404 as a reader. Proof: with `AdminModule.configure(c){ c.apply((_q,res)=>res.json(…)).forRoutes('admin/export') }`, the round-5 spec and e2e stayed green; the new unit test reported `AdminModule.configure: middleware on /admin/export`, the new e2e `/v1/admin/export signed out: expected [ 401, 404 ] to include 200`. The remaining limit is written in the spec header and Decisions.
- P3-2 the sweep would hit the global throttler (120/min) as privileged routes grow → `THROTTLE_LIMIT` raised before this file loads `AppModule`, restored right after; no test of this file relies on throttling (`rate-limits.e2e-spec.ts` owns that and sets its own low limit). Test: 130 calls to `/v1/admin/ping` all 401; red without the raise (`[401, 429]`).
- P3-3 Human to-do SQL wrote `now()` into `TIMESTAMP(3)` columns (session time zone; Prisma stores UTC) → `now() AT TIME ZONE 'UTC'` for `revokedAt`, `deletedAt`, plus `"updatedAt"` in the `User` update, and in the rollback SQL (`tasks.md` Rollback Notes). Checked on `binah_test`: the three columns are `timestamp without time zone`; with `TimeZone = 'Africa/Douala'`, `now()::timestamp(3)` was one hour ahead of `now() AT TIME ZONE 'UTC'`.
- P3-4 the spec header called `/v1` URI versioning and said the e2e calls each route → reworded: `/v1` is `setGlobalPrefix`; the e2e calls the routes whose first segment after it is `admin`/`seller`, non-literal first segments are checked by the unit layer only.
- P3-5 `PRIVILEGED` was anchored on `/v1/(admin|seller)`: a `@Version('2')` admin route at `/v1/v2/admin/…` would be skipped → an optional `v\d+` segment after the prefix. Test (`the sweep helpers`): `/v1/v2/admin/users`, `/v1/V10/seller` match, `/v1/administration`, `/v1/books/admin`, `/v1/v2x/admin` do not; red on the old regex.
- P3-6 `concrete()` used `[:*][A-Za-z0-9_]+`, missing Express 5 quoted names and escapes → built with `path-to-regexp@8.4.2`'s `compile()` (the version Express's `router@2` uses, now a declared dev dependency of `apps/api`), every key from `parse()` filled with `x` (wildcards one segment). Test: `:"user id"`, `{*rest}`, `:id{.:ext}`, `\:literal`; red on the old regex (`'/v1/admin/:"user id"/x'`).

Mutation checks on the new code (each restored): no folder modules as owners → 2 red (real tree, `DeskModule` fixture); module-registered controllers not collected → 2 red (fixture ownership, unreached); no `unreached` report → 1 red; root `/` not held to admin → 1 red; binding space from its controller ignored → 1 red; `configure()` not run → 2 red; throttler not raised → 1 red; old `PRIVILEGED` → 1 red; old `concrete()` → 1 red.

## Security Questions

- **Who may perform this action, and where is that enforced server-side?** `GET /v1/admin/ping`: `ADMIN`; `GET /v1/seller/ping`: `SELLER` or `ADMIN`. Enforced by `@Roles` (`apps/api/src/identity/public/roles.ts`), which runs `AuthenticationGuard` then `RolesGuard` on the controller. The web layouts' check is UX only. Granting a role has no HTTP surface: only `grant-role` run by an operator with database access.
- **What input is hostile, and where is it validated?** The access cookie (verified JWT, then the account re-read, deleted ones refused, in `AccessTokenCookieProvider`); the role is taken from the database row, never from the token or the request. The script's arguments: role from a fixed `Map` (`admin|seller|reader`; `constructor`, `__proto__` and other `Object.prototype` names are a bad call, exit 2), email trimmed and lowercased; unknown or deleted account, unverified email for ADMIN, or a refused downgrade → exit 1, nothing written.
- **What private data could leak?** The ping answers only the caller's own role. The 403 body is the generic `FORBIDDEN` envelope: it does not say which role is needed. The script logs the account id, creation date, email status and roles, never the email. The 403 page shows only the signed-in user's own name in the reader bar.
- **What proves the boundary holds?** `test/identity/roles.e2e-spec.ts` (401/403/200 per role, promotion and demotion on the next request, deleted account), mutation-checked: making `RolesGuard` accept any role turns 4 of its 6 tests red. `src/roles-coverage.spec.ts` reads every controller Nest registers (module paths included) and fails on a privileged handler without the exact roles and both guards; `test/identity/privileged-routes.e2e-spec.ts` calls every served `/v1/admin/*` and `/v1/seller/*` route signed out (401) and as a reader (403), and every middleware mount and random paths there (never 2xx). Middleware bound in a space, and controllers hidden behind a module exported from a space folder, fail the unit test (review round 6, mutation-checked). Mutation-checked: an unguarded `desk` controller mounted at `admin` by `RouterModule` turns both red (the round-4 static walk stayed green); making `RolesGuard` accept any role turns 4 of 6 `roles.e2e-spec.ts` tests and the served-routes test red. `grant-role.spec.ts` proves ADMIN is refused on an unverified email. Web: `__tests__/role-gate.test.tsx`, mutation-checked (dropping the forbidden branch turns 3 of 7 red, recounted in round 5); `__tests__/edge.test.ts` proves the proxy covers `/seller` and `/admin` (mutation-checked: dropping them from the matcher turns it red).

## Test Plan

- API: Supertest e2e for criteria 1–3 and 6, and over every served privileged route; a unit spec for the coverage test and the script.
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
| edge | every privileged controller guarded | `apps/api/src/roles-coverage.spec.ts`; `apps/api/test/identity/privileged-routes.e2e-spec.ts` |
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
