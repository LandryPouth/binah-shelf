# Story 02-01 — Créer un compte et se connecter par email

## User Value

A reader creates an account with a name, an email and a password, and is signed in at once; later they sign in again with the same email and password. This is the walking skeleton of the epic: the Connexion page, the same-origin API route, the session cookies, the `identity` module and the `User` table, end to end.

## Requirements

- Prisma: `User` (id, name, email unique and lower-cased, passwordHash nullable for social accounts later, emailVerifiedAt nullable, role default `READER`, createdAt, deletedAt nullable) and `Session` (id, userId, refresh token hash, user agent label, createdAt, lastUsedAt, expiresAt, revokedAt). One migration.
- `identity` module in `apps/api/src/identity/`, with a `public/` folder exporting `JwtAuthGuard`, `@CurrentUser()`, `SessionUser`. A dependency-cruiser rule enforces the epic's boundaries.
- `POST /v1/auth/register` {name, email, password} and `POST /v1/auth/login` {email, password}:
  - passwords are hashed with argon2id (or Bethl's `password.util` if it is argon2; record the choice);
  - password: 8 characters minimum, 128 maximum;
  - both endpoints set two httpOnly, `Secure` (outside dev), `SameSite=Lax` cookies: `access_token` (JWT, 15 min) and `refresh_token` (opaque, 30 days, stored hashed in `Session`, `Path=/api/v1/auth`).
- `GET /v1/auth/me` → `{ id, name, email, role, emailVerified }`, 401 without a valid access cookie.
- Web:
  - `next.config` rewrites `/api/v1/:path*` to `${API_URL}/v1/:path*`, so the cookies are first-party;
  - server components forward the incoming `cookie` header when they call the API (`apps/web/lib/api.ts`).
- Sign-in and sign-up in a modal over the current page, not on pages of their own (user, 2026-11-28):
  - opened by the address, `?modal=login|signup&next=/path`, through the global overlay model (`apps/web/lib/overlays.ts`, mounted once in the root layout); back closes it;
  - a centred dialog on desktop, a bottom drawer on mobile, with no visible close button (Escape, the backdrop or the handle close it); built on the boards Connexion, Connexion-mobile and Connexion-inscription-mobile, redrawn as the modal on 2026-11-28;
  - the two forms (« Bon retour » / « Première fois ») swap inside the modal;
  - client validation mirrors the server's, but the server decides;
  - after success, go to `next` (a same-site path only) or stay on the page, signed in;
  - `/login` and `/signup` stay as addresses: they redirect to `/?modal=…&next=…`.
- The bar's account icon: once signed in, it shows the reader's initial on the round avatar; signed out, it leads to `/login`.
- Login is throttled (Nest throttler, stricter than the default: 5 attempts per minute per IP and email).
- French messages through next-intl.

## Acceptance Criteria

- [x] Given no account for `aicha@example.com`, when the reader submits the sign-up form with a name, that email and an 8-character password, then a `User` exists with a hashed password (never the plain one), the response sets httpOnly `access_token` and `refresh_token` cookies, and the reader stays on the page they were on, signed in.
- [x] Given an existing account, when the reader signs in with the right email (any case) and password, then they are signed in and `GET /v1/auth/me` answers their name, email and role `READER`.
- [x] Given a wrong password or an unknown email, when the reader signs in, then the API answers 401 `INVALID_CREDENTIALS` with the same message and a similar response time for both cases (no account enumeration).
- [x] Given an email already used, when someone signs up with it, then the API answers 409 `EMAIL_TAKEN` and no second user is created.
- [x] Given a password of 7 characters, when submitted, then the API answers 400 `VALIDATION_FAILED` naming `password`, and the form shows the French message under the field.
- [x] Given six failed logins within a minute for one email, when a sixth is tried, then the API answers 429.
- [x] Given a signed-in reader, when the page reads `document.cookie`, then neither token is visible (httpOnly), and no token appears in any response body.
- [x] Given `/login?next=https://evil.example` (or `?modal=login&next=https://evil.example`), when the reader signs in, then they stay on this site, never on the outside URL.
- [x] Given a sign-up or login request, when it is logged, then neither the email nor the password appears in the log output.
- [x] Given the sign-in modal at 390 px and 1440 px, when rendered, then it matches the Connexion boards (dialog on desktop, drawer on mobile) and every field and button is reachable with the keyboard; on the Android emulator the virtual keyboard does not hide the submit button.

## Edge Cases

- Email with spaces or capitals → trimmed and lower-cased before checking and storing.
- Already signed in → `/login` and `/signup` redirect to `next` (or `/`), and `?modal=login|signup` sends the reader on without opening the modal.
- Name: 1–80 characters, trimmed; emoji allowed.
- Password longer than 128 characters → 400. The cap keeps hashing bounded.
- The access token signing secret is missing from `.env` → the API refuses to start, with a clear message.

## UX

Boards: Connexion, Connexion-mobile, Connexion-inscription-mobile. The Google and Facebook buttons of the boards are not rendered yet (story 02-05). « Mot de passe oublié ? » (in the modal) links to `/forgot-password`, a full-height « à venir » state until story 02-04.

## Out of Scope

- Refresh and sign-out (02-02);
- roles beyond the `READER` default (02-03);
- reset and confirmation emails (02-04);
- Google/Facebook (02-05);
- the account page (02-06).
