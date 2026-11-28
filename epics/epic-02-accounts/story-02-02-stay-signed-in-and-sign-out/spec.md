# Story 02-02 — Rester connecté, se déconnecter

## User Value

A reader stays signed in for weeks without retyping their password. Signing out really ends the session. A page that needs an account sends them to sign in, then brings them back where they were.

## Requirements

- `POST /v1/auth/refresh`:
  - reads the `refresh_token` cookie and issues a new access token and a new refresh token (rotation), updating `Session.lastUsedAt`;
  - the previous refresh token stops working.
- Reuse detection: a refresh token already rotated, presented again, revokes the whole session (and only that session) and answers 401.
- `POST /v1/auth/logout` revokes the current session and clears both cookies. It is idempotent and answers 204 even without a session.
- Expired sessions (30 days without use) are refused; a daily job deletes sessions revoked or expired for more than 30 days (Bethl `refresh-token-cron.service`).
- Web:
  - on a 401 from the API, the server or client helper tries one refresh, then retries the call once;
  - if the refresh fails, private pages redirect to `/login?next=<current path>`;
  - the private pages are `/account`, `/shelf`, `/cart`; the guard is a shared helper in `apps/web/lib/session.ts`, used by their layouts;
  - public pages render signed-out.
- Bar: signed in, the account icon opens `/account`. Sign-out is offered on `/account` (02-06); here a minimal « Se déconnecter » button on the placeholder account page proves the flow.

## Acceptance Criteria

- [ ] Given a signed-in reader whose access token has expired, when they load `/account`, then the page renders signed-in (a silent refresh happened) and the response carries new cookies.
- [ ] Given a refresh token that was already rotated, when it is presented again, then the API answers 401 and the session it belonged to is revoked: its newest refresh token no longer works either.
- [ ] Given a signed-in reader, when they sign out, then both cookies are cleared, the session is revoked, and `GET /v1/auth/me` answers 401 with the old access token after it expires and immediately with the old refresh token.
- [ ] Given a signed-out visitor, when they open `/cart`, then they land on `/login?next=%2Fcart`, and after signing in they are back on `/cart`.
- [ ] Given two devices signed in, when one signs out, then the other stays signed in.
- [ ] Given a session unused for more than 30 days, when its refresh token is presented, then the API answers 401.

## Edge Cases

- Two tabs refresh at the same moment with the same refresh token: the second request must not be treated as reuse. A short grace window (≤ 30 s) on the previous token, recorded in Decisions, or a per-session lock.
- Logout with an expired access token still works (it is keyed on the refresh cookie).
- Clock skew: JWT verification allows 30 s of leeway.

## UX

No new board. The redirect keeps the bar and the full-height layout. A minimal « Se déconnecter » button on the account placeholder; the designed one comes in 02-06 (Compte, Compte-deconnexion-mobile).

## Out of Scope

- The devices list and « sign out everywhere » (02-06);
- roles (02-03).
