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
- [x] `/cart` → `/login` → `/cart` round trip in `cdt`, at 390 px and 1440 px, with the dev test account (review round 1, see Result)

## Human to-do

- [ ] (before: later) Keep the API on a single instance, or move the refresh grace memo (`AuthService.rotations`) to a shared store (Postgres or Redis) before running several instances: otherwise two tabs refreshing at once on two instances count as reuse and sign the reader out, and a sign-out no longer waits for a refresh running on another instance (the device can keep a 15-minute access cookie after « Vous êtes déconnecté »).
- [ ] (before: next-story) Restart your dev API and web servers to pick up the new endpoints and cookies; the user can sign out from `/account`.

## Result

Review round 4 (2aa042c), PASS from both reviewers: the daily job keeps the spent tokens of live sessions again (reuse detection needs their rows; reverses the round 3 purge); a sign-out that fails on the server still clears the device's cookies; the racing-sign-out ordering is documented as best effort and its untested extra macrotask dropped; the session absolute-end cutoff is pinned. Red→green: live token purge restored → `the daily job keeps every spent token…` red; `expiresAt: { lt: now }` → `the daily job deletes sessions…` red (ended-recently purged); logout without `finally` → `a sign-out that fails on the server…` red; each restored by editing.

Browser check, 29/11, orchestrator, web 3100 / API 8100 from this worktree, account test.reader@binah.local: 1440 px — signed-out /cart → /?modal=login&next=%2Fcart, sign-in → back on /cart signed in (« Mon compte, Lecteur Test »), no console error; /account → Se déconnecter → /, then /account → /?modal=login&next=%2Faccount. 390 px — same /cart round trip and sign-out, no horizontal scroll (scrollWidth 390). Servers stopped.

Review round 3 (965c0a9, e8f6613): clock-skew test fixed (it signed a token not yet expired); a sign-out waits for the refreshes it races; the daily job also purged spent refresh tokens of live sessions (reverted in round 4); the reuse test pins that the other device stays signed in; private layouts, the root renewal and the sign-out button are tested where they are mounted; the account-rules parity test (02-01) gets a 20 s timeout, its two cold dynamic imports passed 5 s on a loaded machine (assertion unchanged), and the API e2e suite gets a 20 s `testTimeout` (1007de9): with 06-01's suite running beside it (load ~24), scrypt-bound sign-in tests timed out at 5 s (`credentials never logged`); assertions unchanged. No runtime change to the gate, so the round 1 browser check still stands.

Review round 2 (dac6920, 861e144): gate tested against a Next-like refresh transition; a sign-out racing a refresh no longer mints an access token; the grace window re-checks the account and the session's absolute end; deterministic in-flight test. No change to the gate's runtime behaviour (a dead check removed), so the browser check of round 1 still stands.

What changed:

- API (`apps/api/src/identity`):
  - `POST /v1/auth/refresh`: rotation through `TokenService.refresh()`, and the same successor within 20 s (single-flight memo);
  - `POST /v1/auth/logout`: 204 (500 if the revocation fails), clears the 3 cookies on their paths either way;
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

- `apps/api/test/identity/sessions.e2e-spec.ts`: 24 tests on the real test database.
- Mutation probes:
  - without the grace lookup, `two tabs…` and `within the grace window…` go red;
  - removing the memo eviction on logout breaks no test: since round 1, `stillLive` refuses a spent token of a revoked session on its own, so the eviction only frees memory (see plan Decisions, Concurrent refresh).
- Review round 3 mutation probes, each applied by editing, run, then restored by editing back:
  - without `clockTolerance`: `access tokens allow 30 s of clock skew, not more` red;
  - without `@Cron(...)`, or without `ScheduleModule.forRoot()`: `the cleanup runs every day at 3 am…` red;
  - purge cutoff set to the epoch: the round 3 token-purge test red (that purge and its test were replaced in round 4, see above);
  - without logout's wait for racing rotations: `a refresh past its last check when the sign-out lands answers first…` red;
  - family revocation widened to all the user's sessions: `reused refresh token revokes its session, and only that one` red (`revokedAt` set on the other device);
  - `/cart` layout without `PrivateSection`, `/account` with the wrong section, root layout without `SessionRefresh`, sign-out without `replace("/")`, sign-out failure without its error toast: each turns its `session-wiring.test.tsx` test red.
- Web: `session.test.ts`, `session-client.test.ts`, `session-refresh.test.tsx`, `session-wiring.test.tsx`, `edge.test.ts`.
- By hand over HTTP, API on 8100 and web on 3100 against the dev database:
  - `GET /cart` → 307 `/login?next=%2Fcart`;
  - `GET /cart` with `signed_in=1` → 200 (the gate);
  - `POST /api/v1/auth/logout` → 204;
  - `POST /api/v1/auth/refresh` with no cookie → 401 `UNAUTHENTICATED`.
- Review round 1, servers from this worktree (API on 8100, web on 3100) against the dev database:
  - Dev test account: one account, `test.reader@binah.local`, created through the app's own sign-up (allowed by the user on 29/11). Its password is kept outside the repository.
  - HTTP through the web rewrite:
    - sign in → three cookies (`access_token` and `signed_in` on `/`, `refresh_token` on `/api/v1/auth`);
    - `access_token` dropped → `/me` 401;
    - `POST /api/v1/auth/refresh` → 200, three `Set-Cookie` lines on their paths, refresh token rotated;
    - `/me` → 200.
  - Browser (`cdt`), 1440 px:
    - signed out, `/cart` → 307 `/login?next=%2Fcart` → sign-in modal on `/?modal=login&next=%2Fcart`;
    - signed in → back on `/cart`;
    - 16 min later (access token expired), `/account` reloaded → signed in after `POST /api/v1/auth/refresh` 200 setting a new `access_token`;
    - « Se déconnecter » → `/`; `/account` → `/?modal=login&next=%2Faccount`.
  - Browser, 390 px (a separate, signed-out browser context):
    - same `/cart` → modal → back on `/cart`;
    - `/account` signed in;
    - sign-out → `/`, then `/account` → sign-in modal;
    - no horizontal scroll (scroll width 390).
  - Servers stopped afterwards, ports 3100 and 8100 checked free, test tabs closed.
- Review round 1 fixes, red first:
  - API e2e (`sessions.e2e-spec.ts`):
    - a leftover hint is cleared;
    - a server error keeps the cookies;
    - a spent token of a session revoked inside the grace window is refused;
    - sign-out while a refresh is in flight. This one was already green before the fix, because it depends on timing.
  - Web (`session-refresh.test.tsx`), both red on the old 8 s timer:
    - a slow renewal is waited for;
    - a gate the server keeps goes to `/login` once the page came back.
  - E2e test files clean up only their own users (prefixes `sessions-`, `auth-`).

Environment: Docker Desktop was stopped (the dev and test Postgres on 5433 did not answer). It was started, along with the existing `binah-postgres` container.

### Rollback Notes

- Revert the story's commits; there is no schema change and no migration.
- After a revert, browsers keep a harmless `signed_in=1` cookie until it expires (30 days). Nothing reads it any more.
- Files: `apps/api/src/identity/{auth.controller,auth.service,auth-cookies,access-token.provider,identity.config,identity.module,session-cleanup.service}.ts`, `apps/api/src/app.module.ts`, `apps/web/{proxy.ts,lib/session.ts,lib/session-client.ts,lib/safe-next.ts,lib/edge.ts,app/layout.tsx,app/(reader)/{account,cart,shelf}/*}`, `apps/web/components/auth/{session-refresh,private-section,sign-out-button}.tsx`.
