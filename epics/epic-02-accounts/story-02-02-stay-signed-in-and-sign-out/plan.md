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
- **Concurrent refresh: single-flight with a 20 s memo, in the API process** (`AuthService.rotations`). The first refresh of a token runs; a second one arriving during it, or within 20 s after it, gets the **same** successor pair instead of a new rotation. Both tabs end up with identical cookies. It is not done in the store: `authenticationStoreContract()` (test/identity/session-store.e2e-spec.ts) requires two parallel spends of one token to revoke the family, and that test stays. Trade-off: someone holding the spent token within those 20 s gets the same pair as its owner, the same exposure as any grace window. A sign-out drops the memo entries of its session, so the spent token is refused at once. Limit: the memo lives in one process. With several API instances, two tabs reaching two instances would count as reuse; see `## Human to-do`.
- **Expiry.** Each refresh token lives 30 days from its creation (`REFRESH_TOKEN_TTL`) and every rotation issues a fresh one, so 30 days without use = refused (`expired`). Absolute session lifetime stays 180 days (02-01).
- **The `signed_in` hint cookie** (`signed_in=1`, httpOnly, `Path=/`, 30 days, no secret). The refresh cookie travels on `/api/v1/auth` only (02-01, unchanged), so a page request never carries it, and a server component cannot set cookies anyway. Without the hint the server could not tell a visitor with a session to renew from a stranger. It is set with the tokens and cleared with them (sign-out, refused refresh). Adding it changes no 02-01 cookie name or flag.
- **Where the refresh runs.** In the browser, which alone holds the refresh cookie: the private layouts call `requireSession()` (`lib/session.ts`). Signed in: the page. No hint: a server `redirect('/login?next=…')`. Hint present: `<SessionRefresh next>` posts `/api/v1/auth/refresh` (one per tab, `lib/session-client.ts`), then `router.refresh()` (signed in) or `router.replace('/login?next=…')`. The root layout mounts the same component without `next` on any page with the hint and no reader: public pages first render signed out, then quietly come back signed in. The guard stays in layouts, not in the proxy (plan decision kept); the proxy only writes the page's path (`x-binah-path`) on `/account`, `/shelf` and `/cart`, so the guard knows `next`. "The server helper tries one refresh" from the spec becomes: the server treats a 401 as signed out and leaves the refresh to the browser, since it has neither the refresh cookie nor a way to set the new ones. The browser helper `fetchWithSession()` does the refresh-once-then-retry on client calls.
- **Stuck guard.** If a refresh succeeded but the server still renders the gate 8 s later, the gate goes to `/login` instead of refreshing again: no loop.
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
| 1 | silent refresh | `apps/web/__tests__/session.test.ts::expired access refreshes once: with the session hint, the page asks the browser to refresh instead of redirecting`; `apps/web/__tests__/session-refresh.test.tsx::expired access refreshes once: renewed, the private page renders again signed in`; `apps/api/test/identity/sessions.e2e-spec.ts::refresh rotates: new cookies, the session marked used, the reader still signed in`. Browser check not run (Chrome unreachable through `cdt`); HTTP check by hand: `/cart` with `signed_in=1` renders the gate (200). |
| 2 | reuse revokes the session | `apps/api/test/identity/sessions.e2e-spec.ts::reused refresh token revokes its session` |
| 3 | sign-out | `apps/api/test/identity/sessions.e2e-spec.ts::logout clears cookies and revokes` |
| 4 | redirect and back | `apps/web/__tests__/session.test.ts::private page redirects with next: signed out, no session hint, straight to /login`; back to `next` after signing in: `apps/web/__tests__/auth-redirect.test.ts::signed out: the home page with the modal open, a same-site next kept` and the 02-01 modal tests. HTTP check by hand: `GET /cart` → 307 `/login?next=%2Fcart`; browser round trip not run (no existing account in the dev database, and none may be created). |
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

- [ ] P1 spec.md:24,27 / plan.md traceability rows 1,4 — criteria 1 and 4 ticked with no end-to-end proof (rewrite forwarding the three Set-Cookie headers, `router.refresh()` re-rendering `PrivateSection`, /cart → /login → /cart) — fix: browser round trip at 390 and 1440 with a dev test account (now allowed by the user, e.g. `test.reader@binah.local`, password never committed), plus an HTTP-level check through the running web server (register/sign in, drop `access_token`, POST refresh via the web port, GET `/account` signed in); reword criterion 1 to the real behaviour (a later request carries the new cookies) if needed
- [ ] P2 apps/api/src/identity/auth.controller.ts refresh() catch — any error (a 500 from a DB blip) clears all cookies — fix: clear only on the UNAUTHENTICATED ApiError; test with the store throwing
- [ ] P2 auth.controller.ts refresh() `if (token) this.clear(res)` — hint present without refresh cookie is never cleared, every page fires a refused refresh — fix: clear the hint when the token is missing; update the `a missing one is a plain 401` test
- [ ] P2 apps/api/src/identity/auth.service.ts grace-memo hit — returns cached pair without checking the session is still live (revoked by reuse detection) — fix: on a hit, check the family is not revoked, else unauthenticated()
- [ ] P2 auth.service.ts logout — misses an in-flight rotation whose sessionId is not yet set — fix: evict by token id too, or await in-flight rotations
- [ ] P2 apps/web session-refresh.tsx:12,29 — 8 s fallback to /login is a time guess, a slow successful refresh lands on /login — fix: start the fallback after the refresh transition settles (useTransition) or allow one renewed attempt per page load
- [ ] P2 apps/api/test/identity/sessions.e2e-spec.ts:84-91 — afterAll deletes every `@example.com` user, cross-suite flakiness on the shared test DB — fix: per-file email prefix and delete by it (also in test/auth.e2e-spec.ts if it does the same)
- [ ] P2 tasks.md:19 — user-only actions in prose without `## Human to-do` — fix: the browser check is now done by us; leave no prose-only user action
- [ ] P2 sign-out has no confirmation Drawer/Dialog (board Compte-deconnexion-mobile) — fix: acceptable here per spec; add an explicit line to story 02-06's spec/tasks so it is not forgotten
- [ ] P2 guard in layout only — fix: record in Decisions that pages carrying data must re-check auth next to the data (02-06 onward)
- [ ] P2 refresh/logout under global 120/min only — fix: record the reason in Decisions (high-entropy token)
