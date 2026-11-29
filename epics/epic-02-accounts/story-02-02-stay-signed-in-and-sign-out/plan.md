# Plan — Story 02-02

## Implementation Context

Likely files:
- `apps/api/src/identity/{auth.controller,auth.service,session.repository,session-cleanup.service}.ts`;
- `apps/api/test/sessions.e2e-spec.ts`;
- `apps/web/lib/{api,session}.ts`;
- `apps/web/app/(reader)/{account,shelf,cart}/layout.tsx`;
- `apps/web/messages/fr.json`.

Sources: `~/dev/saas/bethl/apps/api/src/auth/{refresh-token.service,refresh-token-cron.service}.ts` and their specs.

Execution mode: `STRICT`. Scout pre-step: `no`.

Avoid: the account page's design (02-06); any change to the cookie names or flags set in 02-01.

Validation focus: rotation and reuse detection under concurrency, the redirect's `next`, idempotent logout.

## Decisions

- **Rotation with reuse detection, per session.** `@nestjs/authentication`'s `TokenService.refresh()` does the rotation; a refresh-token family is one `Session` row. A stolen refresh token used after its owner has rotated it revokes that session only, not every session of the user. That keeps another device signed in (criterion 5).
- **Concurrent refresh: single-flight with a 20 s memo, in the API process** (`AuthService.rotations`). The first refresh of a token runs; a second one arriving during it, or within 20 s after it, gets the **same** successor pair instead of a new rotation. Both tabs end up with identical cookies. It is not done in the store: `authenticationStoreContract()` (test/identity/session-store.e2e-spec.ts) requires two parallel spends of one token to revoke the family, and that test stays. Trade-off: someone holding the spent token within those 20 s gets the same pair as its owner, the same exposure as any grace window. A sign-out revokes the session, so `stillLive` refuses the spent token at once; it also drops the memo entries of its token and session, which only frees memory (removing that eviction breaks no test, by design: the refusal does not depend on it). Limit: the memo lives in one process. With several API instances, two tabs reaching two instances would count as reuse; see `## Human to-do`.
- **Expiry.** Each refresh token lives 30 days from its creation (`REFRESH_TOKEN_TTL`) and every rotation issues a fresh one, so 30 days without use = refused (`expired`). Absolute session lifetime stays 180 days (02-01).
- **The `signed_in` hint cookie** (`signed_in=1`, httpOnly, `Path=/`, 30 days, no secret). The refresh cookie travels on `/api/v1/auth` only (02-01, unchanged), so a page request never carries it, and a server component cannot set cookies anyway. Without the hint the server could not tell a visitor with a session to renew from a stranger. It is set with the tokens and cleared with them (sign-out, refused refresh). Adding it changes no 02-01 cookie name or flag.
- **Where the refresh runs.** In the browser, which alone holds the refresh cookie: the private layouts call `requireSession()` (`lib/session.ts`). Signed in: the page. No hint: a server `redirect('/login?next=…')`. Hint present: `<SessionRefresh next>` posts `/api/v1/auth/refresh` (one per tab, `lib/session-client.ts`), then `router.refresh()` (signed in) or `router.replace('/login?next=…')`. The root layout mounts the same component without `next` on any page with the hint and no reader: public pages first render signed out, then quietly come back signed in. The guard stays in layouts, not in the proxy (plan decision kept); the proxy only writes the page's path (`x-binah-path`) on `/account`, `/shelf` and `/cart`, so the guard knows `next`. "The server helper tries one refresh" from the spec becomes: the server treats a 401 as signed out and leaves the refresh to the browser, since it has neither the refresh cookie nor a way to set the new ones. The browser helper `fetchWithSession()` does the refresh-once-then-retry on client calls.
- **Stuck guard, no timer** (review round 1). The gate runs `router.refresh()` inside a transition and marks itself renewed in that same transition. When the server sends the signed-in page, the gate unmounts. If the server sends the gate again, it is still mounted once that transition has committed (`renewed` commits with it, so no pending flag is needed), and goes to `/login` instead of refreshing again: no loop. However slow the network, it waits for the page. The 8 s timer it replaces sent a reader whose refresh had succeeded to `/login` on a slow connection.
- **What a refused refresh clears** (review round 1). A refusal (`401 UNAUTHENTICATED`) clears the three cookies, including a leftover `signed_in` hint with no refresh cookie beside it, so the browser stops trying on every page. A bare request with no cookie gets a plain 401 and no `Set-Cookie`. Any other failure (a 500, the database unreachable) keeps the cookies: the session is still alive on the server.
- **The grace memo answers only for a live session** (review round 1). A hit inside the 20 s window checks that its session is not revoked (reuse seen elsewhere, a sign-out that missed the entry), otherwise 401. Sign-out also drops the entry of its own token, which an in-flight rotation has not tied to a session yet (memory only, see Concurrent refresh). Not handled: an error thrown after the library committed the rotation (the user lookup failing) loses the successor, and a retry after 20 s counts as reuse. That needs a database failure in the middle of one request, and the outcome is safe (the reader signs in again).
- **A sign-out answers after the refreshes it races, best effort** (review rounds 3–4). `logout()` revokes, then waits for the rotations of its token or session still in flight in this process (`Promise.allSettled`) before answering, so a refresh that passed its last revocation check just before the sign-out writes its cookies first. Without the wait, `a refresh past its last check when the sign-out lands answers first: the sign-out clears last` goes red. It is ordering, not a guarantee: the two answers travel on separate connections, and a refresh running on another API instance is not in the memo. On a lost race the device keeps an access cookie (valid 15 min at most, not checked against the session) and the hint, then the next refresh is refused and clears everything. The extra macrotask of round 3 was dropped in round 4: no test needed it. Multi-instance: see `## Human to-do`.
- **The daily job keeps the spent refresh tokens of live sessions** (review round 4, reversing round 3). A replayed spent token is caught as a reuse (session revoked, `refresh-token-reused`) only while its row exists; purged, it would be a silent 401 with no revocation. Reuse detection wins: spent rows go with their session (cascade) when the session is purged. Accepted growth: about 100 rows a day per device refreshing every 15 minutes, for at most the session's 180 days. No purge by `expiresAt`, so no index on it is needed and no schema change. The job is registered by name (`session-cleanup`) so a test sees it in the scheduler.
- **A sign-out clears the cookies even when it fails on the server** (review round 4). The controller clears in a `finally`: with the database unreachable the answer is 500, but the device's cookies are gone, so a shared computer always ends signed out locally; the session itself stays alive until it is refused or purged. Tested by `a sign-out that fails on the server still clears the cookies of this device`.
- **Refresh and logout keep the global limit only** (120 a minute per client, behind the edge proof). A refresh token is 256 bits of randomness and is spent on use, so guessing one is out of reach; logout only ends a session the caller already holds. A dedicated limit would only add a way to sign the reader out.
- **The guard lives in layouts, so pages that carry data re-check.** A layout does not re-run on a soft navigation, and a page renders in parallel with its layout. Today's private pages are placeholders, so nothing leaks. From 02-06 on, each private page or data call checks the session next to its data (`requireSession()` in the page, or the API's own guard), the layout's guard being only the redirect.
- **Criterion 1 reworded** (review round 1). It said the page's response carries the new cookies. The page response cannot: only the browser holds the refresh cookie, so the browser's refresh call carries them, then the page renders signed in. Now: « renders signed-in after a silent refresh, whose response carries new cookies ». Same outcome for the reader.
- **Clock skew.** Access tokens are verified with `clockTolerance: '30s'`.
- **Cleanup.** `SessionCleanup` (`@nestjs/schedule`, daily at 03:00) deletes sessions revoked, past their absolute end, or idle until their last token expired, more than 30 days ago. Their refresh tokens go with them (cascade). It is idempotent, so no lock is needed if two instances run it.
- **E2e file under `test/identity/`.** The boundary rule `identity-public-only` lets only identity's own tests import its internals, like the 02-01 store test, so `sessions.e2e-spec.ts` lives there and not at `test/`.

## Test Plan

- API: Supertest e2e on the real test database for criteria 1–3, 5 and 6, plus the concurrency case (two parallel refreshes), the grace window, idempotent logout, clock skew and the cleanup job (`test/identity/sessions.e2e-spec.ts`).
- Web: Vitest for the guard (`session.test.ts`), the browser helpers (`session-client.test.ts`), the gate (`session-refresh.test.tsx`) and the proxy's path header (`edge.test.ts`).
- Browser: `cdt` for the `/cart` round trip.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | silent refresh | `apps/web/__tests__/session.test.ts::expired access refreshes once: with the session hint, the page asks the browser to refresh instead of redirecting`; `apps/web/__tests__/session-refresh.test.tsx::expired access refreshes once: renewed, the private page renders again signed in`; `apps/web/__tests__/session-refresh.test.tsx::like Next, the renewed page comes back in its own transition: the gate waits for it, no /login`; `apps/api/test/identity/sessions.e2e-spec.ts::refresh rotates: new cookies, the session marked used, the reader still signed in`. Outside verify (review round 1): browser (`cdt`, 1440 px) signed in, then `/account` reloaded after the access token had expired (16 min): it rendered signed in after `POST /api/v1/auth/refresh` → 200 setting a new `access_token`; HTTP through the web rewrite (port 3100): `access_token` dropped, `/me` 401, refresh 200 with the three `Set-Cookie` lines on their paths and a rotated refresh token, then `/me` 200. |
| 2 | reuse revokes the session | `apps/api/test/identity/sessions.e2e-spec.ts::reused refresh token revokes its session, and only that one` |
| 3 | sign-out | `apps/api/test/identity/sessions.e2e-spec.ts::logout clears cookies and revokes`; `apps/web/__tests__/session-wiring.test.tsx::signed out: a toast, then the home page rendered signed out` |
| 4 | redirect and back | `apps/web/__tests__/session.test.ts::private page redirects with next: signed out, no session hint, straight to /login`; back to `next` after signing in: `apps/web/__tests__/auth-redirect.test.ts::signed out: the home page with the modal open, a same-site next kept` and the 02-01 modal tests. Outside verify (review round 1): browser (`cdt`) at 1440 px and 390 px, signed out, `GET /cart` → 307 `/login?next=%2Fcart` → the sign-in modal on `/?modal=login&next=%2Fcart`; signed in with the dev test account → back on `/cart`, signed in; at 390 px no horizontal scroll. The wiring is in verify: `apps/web/__tests__/session-wiring.test.tsx::/%s renders its pages inside PrivateSection for that section` (cart, account, shelf). |
| 5 | other devices stay | `apps/api/test/identity/sessions.e2e-spec.ts::logout on one device keeps the other` |
| 6 | 30-day expiry | `apps/api/test/identity/sessions.e2e-spec.ts::stale session refused: unused for more than 30 days` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; no schema change, no migration.

## Review findings

### Round 1 — FAIL (security: PASS; tests vs spec: FAIL, 1 P1)

- [x] P1 spec.md:24,27 / plan.md traceability rows 1,4 — criteria 1 and 4 ticked with no end-to-end proof (rewrite forwarding the three Set-Cookie headers, `router.refresh()` re-rendering `PrivateSection`, /cart → /login → /cart) — fix: browser round trip at 390 and 1440 with a dev test account (now allowed by the user, e.g. `test.reader@binah.local`, password never committed), plus an HTTP-level check through the running web server (register/sign in, drop `access_token`, POST refresh via the web port, GET `/account` signed in); reword criterion 1 to the real behaviour (a later request carries the new cookies) if needed
- [x] P2 apps/api/src/identity/auth.controller.ts refresh() catch — any error (a 500 from a DB blip) clears all cookies — fix: clear only on the UNAUTHENTICATED ApiError; test with the store throwing
- [x] P2 auth.controller.ts refresh() `if (token) this.clear(res)` — hint present without refresh cookie is never cleared, every page fires a refused refresh — fix: clear the hint when the token is missing; update the `a missing one is a plain 401` test
- [x] P2 apps/api/src/identity/auth.service.ts grace-memo hit — returns cached pair without checking the session is still live (revoked by reuse detection) — fix: on a hit, check the family is not revoked, else unauthenticated()
- [x] P2 auth.service.ts logout — misses an in-flight rotation whose sessionId is not yet set — fix: evict by token id too, or await in-flight rotations
- [x] P2 apps/web session-refresh.tsx:12,29 — 8 s fallback to /login is a time guess, a slow successful refresh lands on /login — fix: start the fallback after the refresh transition settles (useTransition) or allow one renewed attempt per page load
- [x] P2 apps/api/test/identity/sessions.e2e-spec.ts:84-91 — afterAll deletes every `@example.com` user, cross-suite flakiness on the shared test DB — fix: per-file email prefix and delete by it (also in test/auth.e2e-spec.ts if it does the same)
- [x] P2 tasks.md:19 — user-only actions in prose without `## Human to-do` — fix: the browser check is now done by us; leave no prose-only user action
- [~] P2 sign-out has no confirmation Drawer/Dialog (board Compte-deconnexion-mobile) — fix: acceptable here per spec; add an explicit line to story 02-06's spec/tasks so it is not forgotten — already there: 02-06 spec.md:17 and its criterion spec.md:34 (bottom drawer at 390 px, centred dialog at 1440 px); nothing to add
- [x] P2 guard in layout only — fix: record in Decisions that pages carrying data must re-check auth next to the data (02-06 onward)
- [x] P2 refresh/logout under global 120/min only — fix: record the reason in Decisions (high-entropy token)

### Round 2 — FAIL (security: PASS, 2 P2; tests vs spec: FAIL, 1 P1)

- [x] P1 apps/web/__tests__/session-refresh.test.tsx:21-25,47-51 — the `router.refresh` mock sets state synchronously inside the caller's transition, unlike Next (returns at once, delivers the page in its own transition); removing `startTransition` around `setRenewed(true); router.refresh()` in components/auth/session-refresh.tsx:31-34 keeps all tests green while the real app sends the reader to /login before the refreshed page arrives — fix: mock `router.refresh` as `() => startTransition(() => setSignedIn(true))` with the signed-in child suspending on `use(page)`; assert no `replace` before `arrive()`, then « Mon compte » and still no `replace`; show it red on that mutant
- [x] P2 components/auth/session-refresh.tsx:46 `!coming` — no test needs it — fix: drop it, or add a test that goes red without it, and keep plan.md "Stuck guard, no timer" accurate
- [x] P2 apps/api/test/identity/sessions.e2e-spec.ts:340 — timing-dependent test, green before the fix — fix: make it deterministic (hold the store's refresh-token read on a deferred promise) or stop citing it as proof
- [x] P2 sessions.e2e-spec.ts:226 — only the cleared refresh cookie's path is checked — fix: also assert `access_token` and `signed_in` cleared with `Path=/`
- [x] P2 apps/api/src/identity/auth.service.ts refresh()/rotate() — a logout racing an in-flight refresh still returns, and the controller sets a fresh 15-min access token after « Vous êtes déconnecté » — fix: at the end of the primary path re-check `isRefreshTokenFamilyRevoked(sessionId)` (as `stillLive` does), throw `unauthenticated()` so the cookies are cleared; assert the in-flight response in the test
- [x] P2 auth.service.ts stillLive() — the grace hit checks only revocation, not a deleted user or the session's absolute end — fix: add the user check `rotate()` does (and absolute end), or record why not in Decisions

Round 2 fixes (commits dac6920, 861e144), each shown red on its mutant then green:
- P1: new test `like Next, the renewed page comes back in its own transition…` (router.refresh → its own `startTransition`, page suspending); red when the gate sets `renewed` outside its transition, green on the code.
- `!coming` dropped: `renewed` commits with the transition, so the flag could never change the outcome; Decision « Stuck guard, no timer » updated.
- In-flight sign-out: the test holds the successor's `saveRefreshToken` until the logout has landed (deterministic); `rotate()` re-checks the family after the library and refuses (401, cookies cleared). Red without the check.
- Grace window: `stillLive()` also refuses a deleted account and a session past its absolute end; two tests, both red on the round-1 code.
- Logout: the cleared `access_token` and `signed_in` are asserted with `Path=/`.

### Round 3 — FAIL (security: PASS, 2 P2; tests vs spec: FAIL, 1 P1)

- [x] P1 apps/api/test/identity/sessions.e2e-spec.ts:430 — `signAt(-15 * 60 * 1000 + 20_000)` signs a token that expires 20 s in the FUTURE; removing `clockTolerance` (access-token.provider.ts:45) keeps every test green — fix: `signAt(-15 * 60 * 1000 - 20_000)` (and check the 40 s refusal case the same way); show red without `clockTolerance`
- [x] P2 tasks.md Result "Mutation probes" + plan.md "Concurrent refresh" — the claim that removing the logout memo eviction goes red is stale (stillLive's revocation check now covers it); the own-token eviction is tested by nothing — fix: drop the eviction as redundant (and say why), or add a test only it makes pass; correct the claims
- [x] P2 sessions.e2e-spec.ts:164 — spec says reuse revokes only that session; not pinned — fix: in the reuse test, sign in a second device and assert it can still refresh and call /me
- [x] P2 wiring untested — removing `PrivateSection` from app/(reader)/{cart,account,shelf}/layout.tsx, or `<SessionRefresh/>` from the root layout, breaks no test; `SignOutButton` untested — fix: a test that each private layout renders PrivateSection with its routes.*, and a SignOutButton test (success → replace("/") + refresh; failure → error toast)
- [x] P2 session-cleanup scheduling untested (deleting `@Cron` or `ScheduleModule.forRoot()` breaks nothing) — fix: assert the job is registered via SchedulerRegistry.getCronJobs()
- [x] P2 apps/api/src/identity/auth.service.ts logout() vs rotate()/stillLive() last revocation check — a refresh past its last check whose Set-Cookie lands after the logout's clearing leaves a 15-min access JWT — fix: in logout(), await the in-flight rotations for this token/session (Promise.allSettled on rotation.result) before revoking, so the clearing response is always last; or record the remaining window in Decisions
- [x] P2 apps/api/src/identity/session-cleanup.service.ts:29-45 — spent RefreshToken rows of live sessions are never purged (~100/day/device) — fix: also delete RefreshToken rows with expiresAt older than the 30-day retention in live sessions (test it), or record as accepted
- [x] nit apps/web/lib/session-client.ts signOut() comment says false only when unreachable — it is any non-2xx — fix the comment
- [x] nit apps/web/__tests__/session-refresh.test.tsx:91-118 — `vi.useRealTimers()` not in afterEach — fix: move to afterEach

### Round 4 — PASS (security: PASS; tests vs spec: PASS)

- [x] P2 apps/api/src/identity/session-cleanup.service.ts:51-53 — purging spent tokens of live sessions removed reuse detection for replays of purged tokens — fix: live sessions keep their spent tokens (2aa042c); `the daily job keeps every spent token of a live session…` is red when the live purge comes back
- [x] P2 session-cleanup.service.ts:51 — no index on `RefreshToken.expiresAt` for the purge — moot: the purge by `expiresAt` is gone (above), no schema change
- [x] P2 apps/api/src/identity/auth.service.ts:163-174 — "sign-out answers last" stated as a guarantee; extra `setImmediate` untested — fix: macrotask dropped, Decision reworded as best effort with the residual window, multi-instance Human to-do extended
- [x] P2 auth.controller.ts logout — a failed revocation (database unreachable) threw before `clear()`, cookies kept — fix: clear in `finally`; `a sign-out that fails on the server still clears the cookies of this device` is red without it
- [x] P2 apps/api/test/identity/sessions.e2e-spec.ts:517-565 — session absolute-end cutoff not pinned (`lt: now` survived) — fix: `endedRecently` survivor; red on that mutant
- [x] nit purge e2e tests run `purge()` over the whole shared test database — noted in both tests: their assertions only read their own ids
