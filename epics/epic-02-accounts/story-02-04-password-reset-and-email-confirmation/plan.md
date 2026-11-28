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
- Resend free tier, checked on resend.com/pricing on <date>: <limits> — to fill in during the story.

## Test Plan

- API: Supertest e2e with an in-memory `MailSender` capturing messages, for every criterion; a unit spec for the dev sink's production refusal.
- Web: Vitest for the forms and the banner.
- Browser: `cdt` for the full reset round trip, using the dev log link.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | reset email sent | `apps/api/test/password-reset.e2e-spec.ts::existing account receives one link` |
| 2 | no enumeration | `apps/api/test/password-reset.e2e-spec.ts::unknown email: same 202, nothing sent` |
| 3 | reset works, sessions revoked | `apps/api/test/password-reset.e2e-spec.ts::new password works, old fails, sessions revoked` |
| 4 | used or expired token | `apps/api/test/password-reset.e2e-spec.ts::used and expired tokens refused` |
| 5 | confirmation and banner | `apps/api/test/email-confirmation.e2e-spec.ts`; `apps/web/__tests__/confirm-banner.test.tsx` |
| 6 | throttling | `apps/api/test/password-reset.e2e-spec.ts::429 on the fourth request` |
| 7 | dev sink, nothing in production logs | `apps/api/src/common/mail/dev-mail-sender.spec.ts`; `apps/api/test/password-reset.e2e-spec.ts::no token or email in production logs` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; drop `OneTimeToken` with the down script.
