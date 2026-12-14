# Story 10-07 — Le guichet caché, derrière un second facteur

## User Value

Someone who types `/admin`, by curiosity or by a typo, lands on the site's ordinary « page introuvable »: nothing says the guichet exists. The owner signs in like everyone, in the same modal, with their password or Google. Before the guichet opens, they type the 6-digit code of their authenticator app (Google Authenticator, Authy, 1Password…). A stolen password alone never opens the guichet. A lost phone is not a dead end: a recovery code, or a reset script run on the server. *(owner, 14/12/2026)*

## What exists today (repo-observed)

- Web: `components/auth/role-section.tsx` (`RoleSection`) guards `/admin` and `/seller`: signed out, a quiet refresh or `/login?next=…`; signed in without the role, the « Cet espace est réservé » state (`SpaceForbidden`). `lib/session.ts` `requireRole`.
- API: `identity/public/roles.ts` `@Roles` / `RolesGuard`: signed out 401 `UNAUTHENTICATED`; without the role, or an ADMIN with an unconfirmed address, 403 `FORBIDDEN`.
- `identity/access-token.provider.ts`: every request reads the user and its `Session` (claim `sid`) from the database; a revoked session or older credentials refuse the token.
- `Session` (id, userId, deviceLabel, createdAt, lastUsedAt, expiresAt, revokedAt). Sign-in by password or social (`identity/social`).
- `identity/scripts/grant-role.ts`: a server script the owner runs to give a role.
- `audit` module (`AuditService.record`), shown in 10-02's journal.
- `app/[locale]/not-found.tsx`: the site's 404 page.

## Requirements

### `/admin` is a 404 for everyone else

- Web: under `/admin` (every page), a visitor signed out, a signed-in non-ADMIN, and an ADMIN with an unconfirmed address get Next's `notFound()`: the site's 404 page with its 404 status. No refresh, no `/login?next=/admin`, no « réservé » state for the admin space. (`/seller` keeps today's behaviour.)
- Signed out is a 404 too: the owner signs in from the ordinary modal first, then types or follows `/admin`. [~] The account menu shows « Guichet » only to an ADMIN: not built, out of scope (no account menu lists the spaces today, so no one can see one; the owner types `/admin`; plan.md, Decisions).
- API: every `@Roles('ADMIN')`-only route answers **404 `NOT_FOUND`** (the generic body of an unknown route) to anyone who is not an ADMIN with a confirmed address, signed out included. Routes open to other roles too keep 401/403. OpenAPI documents 404 instead of 401/403 on admin-only routes.

### The second factor (TOTP)

- An ADMIN's session must hold a **second factor** to use the guichet: `Session.secondFactorAt`, valid **12 hours** (owner 14/12) and never beyond the session. A new sign-in starts without it.
- Web: an ADMIN without a valid second factor who opens `/admin` sees, inside the admin layout, « Code de votre application » (6 digits, `InputOTP` from shadcn) and « Utiliser un code de secours ». Nothing of the guichet (no data, no navigation) is fetched or rendered before.
- API: every admin-only route also needs the second factor; without it, **403 `SECOND_FACTOR_REQUIRED`** (the caller is a confirmed ADMIN, so the guichet's existence is no secret to them).
- **First time (no factor set):** the same screen shows the setup: a QR code (`otpauth://totp/Binah%20Shelf:<email>?secret=…&issuer=Binah%20Shelf`, SHA-1, 6 digits, 30 s), the secret in text to copy, and a code field to confirm. On a correct code: the factor is saved, the session gets its second factor, and **10 recovery codes** are shown once (« Notez-les : chacun sert une fois »), with « Copier » and « J'ai noté mes codes ».
- Routes (`identity`, ADMIN with a confirmed address; the only admin routes reachable without the second factor):
  - `GET /v1/me/second-factor`: `{ enrolled: boolean, validUntil: string | null }`.
  - `POST /v1/me/second-factor/setup`: a new pending secret and its `otpauth` URI, replacing any earlier unconfirmed one (review 4: a pending secret is never handed back, since it is tied to no session); 409 when already enrolled; 5 setups in 15 minutes per account, then 429 `RATE_LIMITED` (review 5). A password change, a password reset and « Déconnecter les autres » drop an unconfirmed secret.
  - `POST /v1/me/second-factor/confirm` `{ code }`: enrols, returns the recovery codes once.
  - `POST /v1/me/second-factor/verify` `{ code }` or `{ recoveryCode }`: marks the session.
- **Codes:** a TOTP code is accepted at ±1 step (30 s) and **never twice** (the last used step is stored). A recovery code is 10 characters from an unambiguous alphabet, stored hashed (SHA-256 with a pepper, as refresh tokens), used once; « Il vous reste N codes de secours » after use, a warning under 3.
- **Limit:** 5 wrong codes in 15 minutes per account → 429 for 15 minutes, 24 hours for the third lock within a day (review 1), the 429 giving the real wait (`login-failures` pattern). Each failure and success is recorded in the audit journal (`SECOND_FACTOR_ENROLLED`, `SECOND_FACTOR_VERIFIED`, `SECOND_FACTOR_FAILED`, `SECOND_FACTOR_RECOVERY_USED`, `SECOND_FACTOR_RESET`), never the code itself.
- **Secret at rest:** AES-256-GCM, key `SECOND_FACTOR_KEY` (32 bytes, base64) from the environment; the API refuses to start in production without it; dev and tests use a fixed test key.
- **Reset:** `identity/scripts/reset-second-factor.ts <email>` (same shape and guards as `grant-role.ts`): removes the factor (a pending one too) and the recovery codes, signs out every session of that account (review 5: a session left on the lost phone must not enrol its own app first), records `SECOND_FACTOR_RESET` with the sessions signed out. The owner runs it on the server, changes the password, then signs in and enrols again.
- Signing out, a password change or « Déconnecter tous les appareils » ends the second factor with the session (it lives on the session).

### Messages and screens

- fr and en; shadcn components only (`InputOTP`, `Button`; errors as a `role="alert"` line under the field, `packages/ui` has no `Alert`), the guichet's frame; 390 and 1440 px.

## Acceptance Criteria

1. Signed out, a reader, a seller, and an ADMIN with an unconfirmed address get the site's 404 (status 404) on `/admin` and `/admin/<any>`.
2. Every admin-only API route answers 404 `NOT_FOUND` to them (signed out included); a route open to several roles is unchanged (test listing every admin-only route, as `roles-coverage.spec.ts`).
3. A confirmed ADMIN without a second factor gets 403 `SECOND_FACTOR_REQUIRED` on every admin-only route, and the code screen on `/admin`, with nothing of the guichet rendered (its reads go out and are refused).
4. First time: QR code and secret; a correct code enrols and shows 10 recovery codes once; a wrong one does not enrol.
5. A correct TOTP code (±30 s) opens the guichet for 12 hours on that session only; another session still asks; the same code is refused the second time.
6. A recovery code opens the guichet once, then is refused; the count left is shown.
7. 5 wrong codes in 15 minutes → 429 for 15 minutes; failures and successes in the journal, never a code.
8. The secret is stored encrypted; the API does not start in production without `SECOND_FACTOR_KEY`.
9. Sign-out, password change and « Déconnecter tous les appareils » end the second factor.
10. `reset-second-factor.ts` removes the factor and the recovery codes and signs out every session of that account; recorded in the journal; a fresh sign-in enrols a new secret.
11. Browser check (cdt) at 390 and 1440 px, fr and en: 404 for a reader, setup, code, recovery code; recorded in `## Result`.

## Edge Cases

- The admin's phone clock drifts: ±1 step accepted; beyond, « Code incorrect : vérifiez l'heure de votre téléphone ».
- An ADMIN who also uses `/seller`: the seller space never asks the second factor.
- Two tabs: the second factor is the session's; both tabs see it after one code.
- A deep link `/admin/journal` without a second factor: the code screen, then the page asked.
- `grant-role` to a new ADMIN: they enrol at their first visit.

## Human to-do

- [ ] (before: deploy) Generate `SECOND_FACTOR_KEY` (`openssl rand -base64 32`) and set it in the production API's environment; keep a copy in the password manager.
- [ ] (after: deploy) Immediately after deploy, before announcing the site, open `/admin` once, enrol the authenticator app and store the recovery codes offline (the first enrolment trusts whoever opens it first).

## Out of Scope (in the Trello « 💡 Idées » list)

- Fingerprint / passkeys (WebAuthn) as a second factor.
- Another admin approving a blocked admin's sign-in.
- Trusted devices (« ne plus demander sur cet appareil pendant 30 jours »).
- An admin sign-in page or URL of its own.
