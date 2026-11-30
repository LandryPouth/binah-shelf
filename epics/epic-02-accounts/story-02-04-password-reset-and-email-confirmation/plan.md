# Plan — Story 02-04

## Implementation Context

Likely files:
- `apps/api/src/common/mail/{mail-sender,resend-mail-sender,dev-mail-sender,templates}.ts`;
- `apps/api/src/identity/{password-reset,email-confirmation}.service.ts`;
- Prisma: `OneTimeToken` (userId, purpose `RESET|CONFIRM`, hash, expiresAt, usedAt), a migration;
- `apps/api/test/{password-reset,email-confirmation}.e2e-spec.ts`;
- `apps/web/app/(reader)/{forgot-password,reset-password,confirm-email}/page.tsx`;
- the banner component in `packages/ui` or `apps/web/components/shell`;
- `apps/web/messages/fr.json`;
- `.env.example` (`RESEND_API_KEY`, `MAIL_FROM`).

Sources: none in Bethl (it has no reset); the Resend Node SDK docs through `ctx7`.

Execution mode: `STRICT`. Scout pre-step: `no`.

Avoid: logging tokens or email addresses (the redactor's allowlist must not be widened for them).

Validation focus: no enumeration, single use and expiry, session revocation on reset, the dev sink only outside production.

## Decisions

- **One `OneTimeToken` table for both purposes**, each token stored as a SHA-256 hash. Both purposes are the same concept and change together (rule of three is not needed for a single table).
- **The dev sink writes the link to the log.** That is the only place a link can appear, and only when `NODE_ENV !== 'production'`; a test proves production never does.
- **The adapter sits in `common/mail`**, because epics 03 (WhatsApp is separate) and 11 will send email too. `identity` depends on the `MailSender` interface, not on Resend.
- **Resend free tier, checked on resend.com/pricing on 30/11/2026**: 3,000 emails a month, 100 a day, 3 custom domains, 30 days of data retention, 1 webhook endpoint, ticket support only; no overage on Free (Resend notifies and offers to upgrade). The API rate limit is per team and the same on every plan (no figure on the page). Enough for the pilot's resets and confirmations; 100 a day is the limit to watch at launch.
- **`fetch` against Resend's REST API (`POST /emails`), not the SDK.** One call does not justify a dependency; a refusal becomes `MailDeliveryError` with a constant code (`RESEND_<NAME>`, `MAIL_UNREACHABLE`), never Resend's message, which may quote the address. `EMAIL_FROM` (already in `.env`) names the sender, not `MAIL_FROM`.
- **The dev sink writes to stdout beside the logger, not through it.** The logger scrubs `?token=` from every line (its allowlist stays as it is); `DevMailSender` writes `[mail] <subject> → <link>`, never the address, and refuses to be built outside `development`/`test` (an unset `NODE_ENV` counts as production). Tests set `RESEND_API_KEY: ''` in both vitest configs, so no test sends a real email even with a key in `apps/api/.env`.
- **Sends run after the answer.** `forgot` and `send-confirmation` count the request (429), answer 202 and do the lookup, token and send in the background (`AccountEmails.later`): neither body, status nor timing tells whether an account exists. Register answers 201 whatever the mail provider does. `AccountEmails.idle()` lets tests and shutdown wait for them.
- **Limits: 3 per 15 min per email AND per client IP**, two separate in-memory counters (the login limiter's class reused), every request counted whether the account exists or not. Accepted risk: behind a carrier-grade NAT, several readers share one address and the per-IP cap can make one wait 15 minutes; revisit with real traffic (epic 12).
- **A reset also ends access tokens.** `User.credentialsChangedAt` is set on reset, rounded UP to the next whole second (review round 1: rounded down, a token signed earlier in the same second by a refresh racing the reset survived); `AccessTokenCookieProvider` refuses an access token whose `iat` is older. A password sign-in made within that second waits for it to pass (`afterCredentialsChange`, under a second), or its own fresh token would be refused. Without it, « every session revoked » would hold for refresh tokens only, the access cookie living 15 more minutes (the 02-03 accepted risk stays for sign-out).
- **Following a reset link confirms the address**: it proves the inbox as well as the confirmation link does.
- **The reset clears this browser's cookies and revokes its session**, whoever it was signed in as (edge case « signed in as someone else »).
- **`@Roles('ADMIN')` requires a confirmed address** (follow-up of 02-03, named in this spec): `RolesGuard` refuses an ADMIN with `emailVerified: false` (403 on admin and seller routes); the web's `requireRole` mirrors it. `admin:grant` drops `--unverified`: the owner confirms with the sign-up link first.
- **A confirmation token is not bound to the address it was sent to.** No email change exists yet; story 02-06 (change of email) must delete the user's `EMAIL_CONFIRMATION` tokens when the address changes.
- **Production refuses to start without `FRONTEND_URL`** (the links' origin) as well as without `RESEND_API_KEY`; `scripts/api-check.mjs` passes placeholders for both, like `JWT_SECRET`, since the export never sends.
- **The reminder is the shell's quiet pill (board Etats)** (review round 1, replacing an inline line): `NoticePill` in `packages/ui` (the offline pill's dark glass, now shared by `OfflineState`), with « Renvoyer le lien » and a 44 px close button, stacked with the offline pill above the tab bar by `ShellNotices`, in the reader, seller and admin frames and on the « réservé » state (where an unconfirmed ADMIN lands). Dismissed per tab session (`sessionStorage`).
- **`/confirm-email` confirms on « Confirmer mon adresse », never on arrival** (review round 1): a link scanner that runs scripts would otherwise confirm an attacker's sign-up with someone else's address. One POST per click (a ref guards clicks in the same frame); a network failure is a retry state, not « expired ». The email says « Si vous n’avez pas créé ce compte, ignorez cet email ». `/reset-password` and `/confirm-email` set `referrer: no-referrer` and `noindex`, and drop `?token` from the address bar once read (`history.replaceState`). Accepted: the token still reaches the web host's request log in the first GET (the host's own logs, 30 min / 48 h, single use); not removable without a POST-only link.
- **The emailed-link pages are full pages of the Connexion boards** (`app/(connexion)/`, review round 1): blobs, the book wall, the brand row with « Continuer sans compte » (« Retour à l’accueil » when signed in) and the glass sheet with the 46 px title, outside the reader shell. 02-01 built no full-page Connexion layout (`/login` opens a modal), so `ConnexionBackdrop` is new; tokens `radius-sheet` (30 px) and `radius-wall-spine` (6 px) added.
- **One reset link at a time, even under concurrent requests** (review round 1): `OneTimeTokens.issue` runs in an interactive transaction behind `pg_advisory_xact_lock(hashtext('one-time-token:<user>:<purpose>'))`. **A reset checks the token before hashing** (`isLive`, a read), so a random token costs no scrypt.
- **`EMAIL_FROM` is required outside development** (review round 1): the `onboarding@resend.dev` fallback only delivers to the Resend account's owner.
- **A sign-in racing a reset keeps no session** (review round 2, P1): the old password could be checked against the row read before the reset, and the session created after the reset's revocation. Chosen: after creating the session, `AuthService.login` re-reads `passwordHash` and `credentialsChangedAt` with `SELECT … FOR SHARE`; if either differs from what it checked, it revokes that session and answers 401 `INVALID_CREDENTIALS`. The share lock waits for a reset still committing (it holds the user row from its first `UPDATE`); a reset starting after the read revokes the new session itself. Rejected: one transaction around the password check and the session, because `@nestjs/authentication` creates the session outside our Prisma transaction; a plain re-read, because a reset whose revocation ran before the session existed but committed after the re-read would still leave it alive (proved by the second test). The rehash on sign-in now writes only over the hash it checked (`updateMany … where passwordHash`), so it can no longer overwrite a reset's new password.
- **The token leaves the address with a history state Next does not own** (review round 2, P3): `replaceState(null, …)` instead of `window.history.state` (which carries `__NA`, so Next kept `?token` in its router URL and a `router.refresh()` wrote it back). Next then takes the clean address as its own without a server round trip (`router.replace` would re-render the page at once). `useLinkToken` keeps the token read in memory: the refreshed page arrives with an empty `token` and keeps the done screen; `ConfirmEmail` keys its step on the kept token (the page no longer keys it on the prop), so another link still starts over.

## Test Plan

- API: Supertest e2e with an in-memory `MailSender` capturing messages, for every criterion; a unit spec for the dev sink's production refusal.
- Web: Vitest for the forms and the banner.
- Browser: `cdt` for the full reset round trip, using the dev log link.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | reset email sent | `apps/api/test/identity/password-reset.e2e-spec.ts::existing account receives one link` |
| 2 | no enumeration | `apps/api/test/identity/password-reset.e2e-spec.ts::unknown email: same 202, nothing sent` |
| 3 | reset works, sessions revoked | `apps/api/test/identity/password-reset.e2e-spec.ts::new password works, old fails, sessions revoked` |
| 4 | used or expired token | `apps/api/test/identity/password-reset.e2e-spec.ts::used and expired tokens refused` (+ `a new request voids the previous link…`, `two resets racing…`) |
| 5 | confirmation and banner | `apps/api/test/identity/email-confirmation.e2e-spec.ts`; `apps/web/__tests__/confirm-banner.test.tsx`; `apps/web/__tests__/account-emails.test.tsx` |
| 6 | throttling | `apps/api/test/identity/password-reset.e2e-spec.ts::429 on the fourth request`; `email-confirmation.e2e-spec.ts::send-confirmation: 429 on the fourth request` |
| 7 | dev sink, nothing in production logs | `apps/api/src/common/mail/dev-mail-sender.spec.ts`; `apps/api/test/identity/account-emails-logs.e2e-spec.ts::no token or email in production logs` |

## Security Questions

- **Who may perform this action, and where is that enforced server-side?** `forgot`, `reset` and `email/confirm` are open: the token (32 random bytes, 30 min or 48 h, single use) is the credential, checked in `OneTimeTokens.consume` by a conditional update (`usedAt: null`, `expiresAt > now`, the purpose), inside the transaction that changes the password or the address. `email/send-confirmation` needs a session (`JwtAuthGuard`) and acts only on the caller's own account. `@Roles('ADMIN')` now also needs `emailVerified` (`RolesGuard`).
- **What input is hostile, and where is it validated?** The email (DTO: trimmed, lowercased, ASCII `IsEmail`, 254 max), the token (string, 1–200, looked up by its SHA-256 only), the new password (8–128, checked before the token is spent). The request rate: 3 per 15 min per email and per IP, before any lookup, then the global 120/min.
- **What private data could leak?** Account existence: same 202, same body and headers, the work done after the answer, the 429 counted for unknown addresses too. Tokens: never stored in clear, never logged (the dev sink only outside production, without the address), `no-referrer` on the pages that carry them. Provider errors: logged as a code and an HTTP status only. Emails carry no personal data beyond the link.
- **What proves the boundary holds?** The e2e files above, mutation-checked on 30/11/2026 (review round 1's checks are listed under Review findings): dropping `usedAt: null` from `consume` turns `a new account gets a confirmation link…` red (the reset path is also protected by deleting the user's reset tokens); dropping the expiry turns `used and expired tokens refused` red; disabling the `credentialsChangedAt` check turns `new password works, old fails, sessions revoked` red; letting `MailRequestLimits.allow` pass everything turns `429 on the fourth request` red; disabling the ADMIN-verified check turns `roles.e2e-spec.ts::an admin whose email is not confirmed…` red. Each restored and green.

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Review findings

### Round 1 (fresh reviewers, 2026-11-30)

Security: **FAIL** (2 P2, 5 P3). Tests, spec and UI: **PASS** (8 P3). All fixed in this round; each new test failed with the fix reverted (mutation), then passed restored.

- Sec P2-1 access token signed in the same second as the reset survived → fixed: `credentialsChangedAt` rounded up; login waits out that second. Test `password-reset.e2e-spec.ts::an access token minted in the same second, just before the reset, is refused; a sign-in right after works` (clock frozen 400 ms into a second). Mutations: `ceil`→`floor` red; login wait removed red.
- Sec P2-2 `/confirm-email` confirmed on page load (link scanners) → fixed: explicit « Confirmer mon adresse », email line « Si vous n’avez pas créé ce compte, ignorez cet email », 02-05 follow-up written in `story-02-05-google-and-facebook/spec.md` Edge Cases (linking a provider to an account with a password). Tests `account-emails.test.tsx::does nothing on arrival…`, `…sends one request, even clicked twice under StrictMode…`; `email-confirmation.e2e-spec.ts::a new account gets a confirmation link…` (the line). Mutations: confirm in a mount effect red; in-flight ref removed red (two clicks in one act); email line removed red.
- Sec P3-1 two concurrent forgot requests left two live tokens → fixed (advisory lock). Test `two links asked at the same moment: only one stays live` (5 rounds). Mutation: lock removed red (2 live).
- Sec P3-2 reset hashed before checking the token → fixed (`isLive` first). Test `an unknown token is refused before the new password is hashed` (spy on `PasswordHasher.hash`). Mutation: check removed red.
- Sec P3-3 token left in the URL/history → fixed (`useDropTokenFromAddress`); host request log exposure recorded in Decisions. Tests `drops the token from the address bar once read…`, `does nothing on arrival…`. Mutation: hook body removed red.
- Sec P3-4 unconfirmed existing ADMINs lose access on deploy → documented in tasks.md Human to-do (before: deploy), with the SQL to list them.
- Sec P3-5 production fell back to `onboarding@resend.dev` → fixed (`EMAIL_FROM` required outside development; `api-check.mjs` placeholder; `.env.example`). Test `dev-mail-sender.spec.ts::production refuses to start without EMAIL_FROM…` (red before the fix).
- UI P3-1 `/reset-password` without a token said « vérifiez votre réseau » → fixed (invalid-link state at once; client returns `linkInvalid`). Test `a link without its token says at once it is no longer valid, and offers a new one`. Mutations: state removed red; client guard removed red.
- UI P3-2 any confirm failure shown as « expiré » → fixed (`failed` state, « Réessayer »). Test `a network failure is not an expired link…`. Mutation: failure mapped to invalid red.
- UI P3-3 « once » not proven → replaced by one POST per click under StrictMode (see P2-2).
- UI P3-4 layout wiring untested → test `the reader layout shows it from /v1/auth/me…`. Mutation: `emailUnconfirmed={false}` red.
- UI P3-5 reminder only in the reader shell → seller and admin frames and the « réservé » state. Tests `the seller frame shows it too`, `an admin whose address is unconfirmed sees it on the « réservé » state…`, `role-gate.test.tsx` (seller layout passes `emailUnconfirmed`). Mutations: each wiring removed red.
- UI P3-6 board fidelity → reminder is the Etats pill (`NoticePill`); the three pages are full Connexion pages (see Decisions). Tests `is the quiet pill of the shell…` (mutation: border-b line red), `are full pages of the Connexion board…`. Checked in `cdt` at 390 and 1440.
- UI P3-7 focus and announcements → new titles focused (`focusTitle`), focus to the close button after « Renvoyer », to `#contenu` after closing, errors cleared on edit and re-mounted per try (`key`). Mutations: title focus, close-button focus, page focus, clear-on-edit, alert key each red.
- UI P3-8 stale `--unverified` in 02-03 tasks.md → updated (confirm with the sign-up link, then `admin:grant`; points to 02-04 Human to-do).

### Round 2 (fresh reviewer, 2026-11-30)

- P1 a sign-in with the old password racing a reset kept a live session (read user + old password checked → reset commits → session created after the revocation; its refresh token worked) → fixed: re-read under `FOR SHARE` after the session exists, revoke and 401 if the credentials changed (Decisions). Tests `password-reset.e2e-spec.ts::a sign-in with the old password racing the reset keeps no session` (the reset commits between the password check and the session) and `…a sign-in creating its session while the reset is still committing keeps no session` (the reset's writes held open until after the session exists). Red without the fix: both `expected 401 "Unauthorized", got 200 "OK"` on `POST /v1/auth/refresh` with the raced session's refresh token. Mutation: `FOR SHARE` removed → the second test red (same message), the first green.
- P3 `?token` came back into the address bar after `router.refresh()` (`replaceState` kept Next's `__NA` state) → fixed: non-Next state, token kept in memory (`useLinkToken`, Decisions). Tests `account-emails.test.tsx::the link's token, once dropped, does not come back` (Next 16.4's history patch emulated: `__NA` entries leave its URL alone, `refresh()` writes its URL back): reset and confirm, then re-rendered without the token, still done; another link starts over. Red without the fix: `expected '?token=tok_789' to be ''`, `expected '?token=confirm_ok' to be ''`.
- Test helper `resetToken` now waits for pending sends first: under load the sign-up's confirmation email could land after the reset email (`expected '/confirm-email' to be '/reset-password'`).

## Rollback

Revert the merge; drop `OneTimeToken` with the down script.
