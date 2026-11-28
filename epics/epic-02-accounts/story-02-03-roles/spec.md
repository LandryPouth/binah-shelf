# Story 02-03 — Rôles : lecteur, vendeur, admin

## User Value

Each part of the app answers only to the people it is for: the seller space to sellers, the admin space to admins. The check happens on the server, so hiding a button is never the only protection (rule C3).

## Requirements

- `@Roles(...)` and `RolesGuard` exported from `identity/public`. A route with `@Roles('ADMIN')` answers 403 `FORBIDDEN` to a signed-in reader, and 401 to a signed-out caller.
- `GET /v1/admin/ping` (admin) and `GET /v1/seller/ping` (seller or admin): two minimal protected endpoints that prove the guard until epics 03 and 10 add real ones. They are documented in OpenAPI.
- The role is read from the database on each guarded request (or carried in the access token and re-read at refresh). A demoted user loses access within the access token's lifetime at most (15 min); record the choice.
- Web:
  - the `(seller)` and `(admin)` layouts check the role server-side;
  - a signed-out visitor goes to `/login?next=…`;
  - a signed-in reader without the role sees a full-height state, « Cet espace est réservé aux libraires » or « … à l'équipe Binah Shelf », with a way back home. They get no 404 that hides the space and no redirect loop.
- First admin: `pnpm --filter @binah/api run admin:grant <email>` sets `ADMIN` on an existing account. There is no HTTP endpoint for it; the script refuses an unknown email.
- The seller role is granted by shop validation in epic 03. Here it can be set only by the same script (`seller:grant`), for tests and the pilot.

## Acceptance Criteria

- [ ] Given a signed-in reader, when they call `GET /v1/admin/ping`, then the API answers 403 `FORBIDDEN`; signed out, it answers 401.
- [ ] Given an admin, when they call `GET /v1/admin/ping` and `GET /v1/seller/ping`, then both answer 200.
- [ ] Given a seller, when they call `GET /v1/seller/ping`, then it answers 200, and `GET /v1/admin/ping` answers 403.
- [ ] Given a signed-in reader, when they open `/seller`, then they see the full-height « réservé aux libraires » state with « Retour à l'accueil », and the seller navigation is not rendered.
- [ ] Given `admin:grant` run on an existing email, when that user next refreshes their session, then `/admin` opens for them; given an unknown email, the script exits non-zero and changes nothing.
- [ ] Given a user demoted from admin, when 15 minutes have passed (or at their next refresh), then `/v1/admin/ping` answers 403.

## Edge Cases

- A deleted account (02-06) is refused by every guard, even with a token still valid.
- The role check on the web is UX only; every seller and admin API route carries its own guard. A test checks that every controller under `admin/` and `seller/` declares `@Roles`.

## UX

Board Etats, for the full-height states. The seller and admin shells are unchanged for those with the role.

## Out of Scope

- Opening a shop, and the seller role granted by validation (epic 03);
- admin tools (epic 10).
