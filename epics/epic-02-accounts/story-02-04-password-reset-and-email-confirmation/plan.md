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
- **A reset also ends access tokens.** `User.credentialsChangedAt` (whole seconds) is set on reset; `AccessTokenCookieProvider` refuses an access token whose `iat` is older. Without it, « every session revoked » would hold for refresh tokens only, the access cookie living 15 more minutes (the 02-03 accepted risk stays for sign-out).
- **Following a reset link confirms the address**: it proves the inbox as well as the confirmation link does.
- **The reset clears this browser's cookies and revokes its session**, whoever it was signed in as (edge case « signed in as someone else »).
- **`@Roles('ADMIN')` requires a confirmed address** (follow-up of 02-03, named in this spec): `RolesGuard` refuses an ADMIN with `emailVerified: false` (403 on admin and seller routes); the web's `requireRole` mirrors it. `admin:grant` drops `--unverified`: the owner confirms with the sign-up link first.
- **A confirmation token is not bound to the address it was sent to.** No email change exists yet; story 02-06 (change of email) must delete the user's `EMAIL_CONFIRMATION` tokens when the address changes.
- **Production refuses to start without `FRONTEND_URL`** (the links' origin) as well as without `RESEND_API_KEY`; `scripts/api-check.mjs` passes placeholders for both, like `JWT_SECRET`, since the export never sends.
- **The reminder is an inline line above the page**, border-bottom, muted icon, accent text action and a 44 px close button; no colour of warning, no glass (the « Verre opaque » rule of `ui-rules.md` is not on `develop` yet; nothing here is translucent). Dismissed per tab session (`sessionStorage`).
- **`/confirm-email` confirms on arrival** (one POST per token per page load, guarded against React's double effect); a mail scanner that only GETs the page spends nothing. `/reset-password` and `/confirm-email` set `referrer: no-referrer` and `noindex`.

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
- **What proves the boundary holds?** The e2e files above, mutation-checked on 30/11/2026: dropping `usedAt: null` from `consume` turns `a new account gets a confirmation link…` red (the reset path is also protected by deleting the user's reset tokens); dropping the expiry turns `used and expired tokens refused` red; disabling the `credentialsChangedAt` check turns `new password works, old fails, sessions revoked` red; letting `MailRequestLimits.allow` pass everything turns `429 on the fourth request` red; disabling the ADMIN-verified check turns `roles.e2e-spec.ts::an admin whose email is not confirmed…` red. Each restored and green.

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; drop `OneTimeToken` with the down script.
