# Plan — Story 02-01

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` and a new migration;
- `apps/api/src/identity/{identity.module,auth.controller,auth.service,password,tokens,session.repository}.ts`;
- `apps/api/src/identity/public/{jwt-auth.guard,current-user.decorator,session-user}.ts`;
- `apps/api/src/identity/dto/`;
- `apps/api/test/auth.e2e-spec.ts`;
- `.dependency-cruiser.cjs`;
- `apps/web/next.config.*` (rewrite);
- `apps/web/lib/api.ts` (forward cookies);
- `apps/web/lib/session.ts` (server: `getSessionUser()` through `/v1/auth/me`);
- `apps/web/app/(reader)/{login,signup}/page.tsx` and a shared `auth-forms.tsx`;
- `apps/web/messages/fr.json`;
- `packages/ui/src/components/top-nav.tsx` (avatar initial);
- `apps/api/openapi.json` and the client types (regenerated).

Sources: `~/dev/saas/bethl/apps/api/src/auth/{auth.service,auth.controller,password.util,jwt.strategy,auth.timing.spec}.ts`.

Execution mode: `STRICT`. Scout pre-step: `no`.

Avoid: Bethl's socket tokens, agency roles and account-status flows; changing the error body or the logger.

Validation focus:
- timing-safe login (no enumeration);
- cookies flags;
- `next` redirect validation;
- redaction of email and password;
- the boundary rule;
- the virtual keyboard on Android.

## Decisions

- **Sessions in httpOnly cookies, through a same-origin rewrite.** Cookies set by the API on `/api/v1/*` of the web origin are first-party. That avoids Bethl's `SameSite=None` cross-site cookies, and the page never holds a token. The rewrite is the assumption this story tests.
- **Access tokens are short, refresh tokens rotate.** The access JWT lasts 15 min. The refresh token is opaque, stored hashed per `Session` row, so the account page (02-06) can list and revoke devices. Rotation and reuse detection come in 02-02.
- **Login timing.** An unknown email still runs one hash verification against a fixed dummy hash (Bethl `auth.timing.spec`).
- **Library: `@nestjs/authentication` 0.1.8.** JWT access cookie plus rotating refresh-token families, cookie mode, CSRF through `app.enableCsrfProtection({ trustedOrigins })`. Passwords use its scrypt hasher (`$scrypt$`, logN 17, about 128 MiB per hash), not argon2: no native dependency, and the library verifies and rehashes itself. Sizing: four hashes at once (libuv's default pool) take about 512 MiB, so the API instance needs at least 1 GB, or `logN: 16` (64 MiB) — to confirm with the user before the first deploy.
- **A `RefreshToken` table besides `Session`.** One `Session` row is one token family (a signed-in device); each rotated token is its own hashed row. Revocation sits on the session, so a successor saved after a revoke is revoked too.
- **No foreign key from `Session.userId` to `User`.** The library writes the family before the app can attach it; the cleanup of a deleted user's sessions is done in code (`afterAll` in the e2e, the delete in 02-06).
- **Login limits: failures per address and email, attempts per address (review, 2026-11-28).** Five *failed* sign-ins a minute for one address and one email answer 429 (`identity/login-failures.ts`): successes never count, and junk attempts from elsewhere cannot lock the owner out. On top, `POST /login` takes 30 attempts a minute per address (`LOGIN_IP_LIMIT`), so one address cannot try email after email. In memory, one API instance.
- **The client address behind the web server (review round 2, 2026-11-28).** Every browser call reaches the API through the web server's rewrite, which forwards the browser's own `X-Forwarded-For` unchanged (Next appends nothing), and server renders call the API from the web server too. So the web names the visitor: `proxy.ts` (for `/api/v1/*`) and `visitorApi()` set `x-binah-client-ip` from the platform's `x-real-ip` / `x-forwarded-for` (Vercel overwrites them, so a browser cannot forge them there) and `x-binah-edge` = `EDGE_PROXY_SECRET`, replacing anything the browser sent under those names. The API trusts the named address only with that proof (constant-time compare); otherwise it keys on the connection, behind `TRUST_PROXY_HOPS` appending proxies of its own platform (Render: 1), default 0. Addresses are normalised: no port, IPv4-mapped unwrapped, IPv6 by /64. `/me` keeps the per-client limit, and the web only asks it when an access cookie is present. Checked through the real rewrite (dev servers, `THROTTLE_LIMIT=3`): visitor A 401 ×3 then 429, visitor B 401; a claimed address without the proof shares the connection's bucket.
- **Every page renders per request.** The root layout reads the session (cookies) to mount the auth modal for signed-out visitors only, so no route is prerendered. Accepted: the catalog is live data anyway. It is also what lets the bar read the query (`useSearchParams`) without a Suspense boundary; moving the session read out of the root layout means wrapping the bar first.
- **CSRF: origin check on every state-changing request.** `FRONTEND_URL` lists every web origin (comma-separated); any other origin is refused with 403. The emulator's `http://10.0.2.2:3100` must be listed when testing on Android.
- **Sessions end 180 days after sign-in at the latest**, whatever the use (the family's absolute end); 30 days without use end it earlier.
- **Avatar: the reader's initials** (`lib/initials.ts`), on the round avatar of the bar; signed out, the icon opens the sign-in modal.
- **Auth in a modal, not on pages (user, 2026-11-28).** A global overlay model driven by the address (`?modal=` for dialogs, `?sheet=` for side panels), mounted once in the root layout, opened with `router.push(…, { scroll: false })` so Back closes it, and closed with `router.replace` so Back never reopens it. `Overlay` (packages/ui) gained `placement="center" | "side"`: a dialog or a right-hand panel on desktop, the same bottom drawer on mobile. `/login` and `/signup` remain as redirects to `/?modal=…&next=…`, so old links and private pages keep working. Already signed in: the redirect goes straight to `next`, and the modal never opens.
- **No visible close button on global overlays (user, 2026-11-28).** Escape, the backdrop and the drawer handle close them; a close button stays for the keyboard and screen readers, drawn only when it has focus.
- **One set of rules, shared.** Name, email and password rules live in `packages/shared/src/accounts.ts` (zod) for the web forms; the API's DTOs keep their own constants (lengths checked equal in `identity.spec.ts`). The email syntax still differs: the API's `IsEmail` (ASCII local part) accepts a few addresses zod refuses (`a!b@…`, an accented domain); such an account could only be made by calling the API directly. Left for a later story.
- **Roles.** `role` is a single enum on `User` (`READER`, `SELLER`, `ADMIN`): rule C3 names three roles and no one holds two at once. A seller still reads and buys.

## Test Plan

- API: Supertest e2e on the real test database, for each API criterion. Unit specs for the password hashing and the `next` path check.
- Web: Vitest for the forms (validation messages, `next` handling).
- Rendering: `cdt` at 390 and 1440 px, then the Android emulator for the keyboard.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | sign-up creates a hashed user, sets the cookies | `apps/api/test/auth.e2e-spec.ts::register: hashed password, httpOnly cookies` |
| 2 | sign-in, `/me` | `apps/api/test/auth.e2e-spec.ts::login then me` |
| 3 | no enumeration | `apps/api/test/auth.e2e-spec.ts::unknown email and wrong password answer alike`; `::a short wrong password is a 401 like any wrong one, not a 400` |
| 4 | email taken | `apps/api/test/auth.e2e-spec.ts::409 EMAIL_TAKEN` |
| 5 | short password | `apps/api/test/auth.e2e-spec.ts::400 naming password`; `apps/web/__tests__/auth-modal.test.tsx::a 7-character password is refused under the field…` |
| 6 | throttling | `apps/api/test/auth.e2e-spec.ts::429 after five failures`; `::the failure limit is per address and email: the owner still signs in from elsewhere`; `::signing in successfully never counts toward the limit`; `apps/api/src/identity/login-failures.spec.ts`; `apps/api/src/common/client-ip.spec.ts` |
| 7 | tokens never readable | `apps/api/test/auth.e2e-spec.ts::no token in bodies, cookies httpOnly` |
| 8 | `next` stays on site | `apps/web/__tests__/safe-next.test.ts`; `apps/web/__tests__/auth-modal.test.tsx`; `apps/web/__tests__/auth-redirect.test.ts` |
| 9 | no email or password in logs | `apps/api/test/auth.e2e-spec.ts::credentials never logged` |
| 10 | boards at both widths, keyboard | `apps/web/__tests__/auth-modal.test.tsx` (dialog / drawer); `packages/ui/src/components/overlay.test.tsx`; `cdt` + emulator check, recorded in `## Result` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge. The two migrations only add tables, an enum, an index and a check; the down script is in `tasks.md` → Rollback Notes.
