# Tasks — Story 02-02

## Status: in-progress

## Pre-Implementation

- [x] Read `RULES.md`, this story's `spec.md` and `plan.md`, Bethl's refresh-token service and cron

## Implementation

- [x] Refresh with rotation, grace window, reuse detection
- [x] Logout, idempotent; cleanup job
- [x] Web: refresh-once helper, private layouts redirect with a safe `next`
- [x] Minimal sign-out button on the account placeholder

## Validation

- [x] Commands of `plan.md` green
- [~] `/cart` → `/login` → `/cart` round trip in `cdt`, at 390 px and 1440 px — not run: Chrome unreachable through `cdt` (« Browser was closed while initializing »), and the dev database holds no account to sign in with (none may be created). Covered by the tests in `plan.md` and by hand over HTTP (see Result).

## Human to-do

- [ ] (before: later) Keep the API on a single instance, or move the refresh grace memo (`AuthService.rotations`) to a shared store (Postgres or Redis) before running several instances: otherwise two tabs refreshing at once on two instances count as reuse and sign the reader out.
- [ ] (before: next-story) Restart your dev API and web servers to pick up the new endpoints and cookies; the user can sign out from `/account`.

## Result

What changed:

- API (`apps/api/src/identity`):
  - `POST /v1/auth/refresh`: rotation through `TokenService.refresh()`, and the same successor within 20 s (single-flight memo);
  - `POST /v1/auth/logout`: always 204, clears the 3 cookies on their paths;
  - `signed_in` hint cookie; 30 s JWT leeway;
  - `SessionCleanup`, a daily job, with `ScheduleModule.forRoot()` in `AppModule`;
  - OpenAPI document and client regenerated.
- Web (`apps/web`):
  - `requireSession()`, `canRefreshSession()` (`lib/session.ts`); `loginHref()` (`lib/safe-next.ts`); `refreshSession`, `fetchWithSession`, `signOut` (`lib/session-client.ts`);
  - the proxy writes `x-binah-path` on the private sections;
  - `PrivateSection` and `SessionRefresh` components; `layout.tsx` for `/account`, `/cart` and `/shelf`;
  - the root layout refreshes in the background;
  - the « Se déconnecter » button on the account placeholder, which shows an info toast « Vous êtes déconnecté. ».
- The 02-01 test `no token in bodies, cookies httpOnly` now names the three cookies it expects. It still checks exactly the two tokens; the hint's value must be `1`.

Proof:

- `apps/api/test/identity/sessions.e2e-spec.ts`: 15 tests on the real test database.
- Mutation probes:
  - without the grace lookup, `two tabs…` and `within the grace window…` go red;
  - without the memo eviction on logout, `logout right after a refresh…` goes red.
- Web: `session.test.ts`, `session-client.test.ts`, `session-refresh.test.tsx`, `edge.test.ts`.
- By hand over HTTP, API on 8100 and web on 3100 against the dev database:
  - `GET /cart` → 307 `/login?next=%2Fcart`;
  - `GET /cart` with `signed_in=1` → 200 (the gate);
  - `POST /api/v1/auth/logout` → 204;
  - `POST /api/v1/auth/refresh` with no cookie → 401 `UNAUTHENTICATED`.
- Browser (`cdt`) not run: the daemon could not reach Chrome.

Environment: Docker Desktop was stopped (the dev and test Postgres on 5433 did not answer). It was started, along with the existing `binah-postgres` container.

### Rollback Notes

- Revert the story's commits; there is no schema change and no migration.
- After a revert, browsers keep a harmless `signed_in=1` cookie until it expires (30 days). Nothing reads it any more.
- Files: `apps/api/src/identity/{auth.controller,auth.service,auth-cookies,access-token.provider,identity.config,identity.module,session-cleanup.service}.ts`, `apps/api/src/app.module.ts`, `apps/web/{proxy.ts,lib/session.ts,lib/session-client.ts,lib/safe-next.ts,lib/edge.ts,app/layout.tsx,app/(reader)/{account,cart,shelf}/*}`, `apps/web/components/auth/{session-refresh,private-section,sign-out-button}.tsx`.
