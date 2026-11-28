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

- **Rotation with reuse detection, per session.** A stolen refresh token used after its owner has rotated it kills that session, not every session of the user. That keeps another device signed in, matching criterion 5.
- **Concurrent refresh.** The previous refresh token stays valid for a 20 s grace window after rotation, and only within the same session. Simpler than a lock, and enough for two tabs.
- **Where the guard runs.** The guard sits in the private routes' layouts (server components), not in a Next middleware. The middleware cannot call the API with the Nest error shape cleanly, and the layout already has the session.

## Test Plan

- API: Supertest e2e on the real test database for criteria 1–3, 5 and 6, plus the concurrency case (two parallel refreshes).
- Web: Vitest for the redirect helper.
- Browser: `cdt` for the `/cart` round trip.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | silent refresh | `apps/web/__tests__/session.test.ts::expired access refreshes once`; `cdt` check in `## Result` |
| 2 | reuse revokes the session | `apps/api/test/sessions.e2e-spec.ts::reused refresh token revokes its session` |
| 3 | sign-out | `apps/api/test/sessions.e2e-spec.ts::logout clears cookies and revokes` |
| 4 | redirect and back | `apps/web/__tests__/session.test.ts::private page redirects with next`; `cdt` round trip |
| 5 | other devices stay | `apps/api/test/sessions.e2e-spec.ts::logout on one device keeps the other` |
| 6 | 30-day expiry | `apps/api/test/sessions.e2e-spec.ts::stale session refused` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; no schema change.
