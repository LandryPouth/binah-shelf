# Plan — Story 03-02

## Implementation Context

Likely files:
- `apps/api/src/common/phone-messages/{phone-code-sender,dev-phone-code-sender,whatsapp-cloud-code-sender,phone-messages.module}.ts` and specs;
- `apps/api/src/phone-verification/{phone-verification.module,phone-verification.controller,phone-verification.service,phone-verification.dto,phone-number}.ts`, `apps/api/src/phone-verification/public/index.ts`;
- `apps/api/prisma/schema.prisma` + one migration (`PhoneVerification`);
- `apps/api/src/shops/shop-application.service.ts` (the `PHONE_NOT_VERIFIED` / `PHONE_IN_USE` gate, the `phone` field);
- `apps/api/src/common/logging/redact.ts` only if a new safe key is needed (say why);
- `apps/api/.env.example` (`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME`, `PHONE_CODE_PEPPER`), no values;
- `apps/api/test/phone-verification.e2e-spec.ts`;
- `apps/web/components/onboarding/phone-code-step.tsx`, `apps/web/components/onboarding/code-boxes.tsx`, `apps/web/lib/phone-verification.ts`, `apps/web/app/(onboarding)/sell/onboarding/page.tsx` (mount the step), `apps/web/__tests__/phone-code.test.tsx`, `apps/web/messages/fr.json` (`phoneCode`);
- regenerated OpenAPI files; `.dependency-cruiser.*` (`common/phone-messages` reachable only from `phone-verification`).

Search anchors: `MailSender`, `DevMailSender`, `createMailSender`, `isDevelopmentLike` (`common/mail`); `one-time-tokens.ts` (hash, expiry, single use); `mail-request-limits.ts`, `login-failures.ts` (per-account limits); the throttler in `app.module.ts`; `SAFE_KEYS` in `common/logging/redact.ts`.

Execution mode: `STRICT` (a new external trust boundary, a secret-bearing flow, brute-force limits, a migration). Scout pre-step: `no`.

Avoid: a Meta SDK with a large dependency tree (a `fetch` client of a few lines is enough; if a package is used, record why); the webhook route (03-06); the payout number.

Validation focus:
- the code is never stored, logged or returned; only its peppered hash;
- the limits (tries, expiry, hourly, resend) under e2e with an injected clock;
- the Cloud API sender against a stubbed `fetch`: payload, timeout, error mapping;
- the production refusal without variables;
- on the Android emulator: numeric keyboard, paste, autofill attribute.

## Security Questions (for the STRICT review)

- Who may act: a signed-in account, on its own verification only (session user id).
- Hostile input: the phone (normalised, Cameroon only), the code (6 digits exactly), Meta's responses (treated as untrusted, only mapped codes kept).
- Brute force: 10⁶ codes, 3 tries per code, 3 codes per hour per account, plus per-IP throttling: at most 9 guesses per hour per account.
- Secrets: the access token only from env, never logged; the pepper from env; constant-time hash comparison.
- Cost abuse: the hourly limit caps paid messages per account; per-IP limit caps account farming. Record the residual risk.

## Decisions

- **Adapter named for what it sends (`PhoneCodeSender`), not for WhatsApp**, so an SMS transport is one more class and an env switch.
- **Codes are peppered SHA-256**, not bcrypt: short-lived, try-limited; the pepper stops an offline guess from a database leak.
- **The webhook is story 03-06**, not this one (decision of 01/12/2026, see the epic): this story stays one focused pass, and stores the `wamid` that 03-06 needs.
- **Meta Cloud API directly**, the contact number never public (human, 01/12/2026).

## Test Plan

- TDD: unit for phone normalisation and the limit rules (clock injected); e2e for criteria 1–5; unit with stubbed `fetch` for criterion 6.
- Web Vitest: the step's states and the countdown (fake timers).
- Browser: `cdt` at 390 and 1440 px; `cdt android` for paste and keyboard, emulator closed afterwards.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | dev code, hash only | `apps/api/test/phone-verification.e2e-spec.ts::dev sender prints the code, the database holds its hash` |
| 2 | right code, single use | `apps/api/test/phone-verification.e2e-spec.ts::right code verifies once` |
| 3 | 3 tries | `apps/api/test/phone-verification.e2e-spec.ts::three wrong codes kill the code` |
| 4 | expiry, hourly, resend | `apps/api/test/phone-verification.e2e-spec.ts::expiry, hourly limit and resend delay` |
| 5 | application gate | `apps/api/test/shops.e2e-spec.ts::an application needs its phone verified` |
| 6 | production, Cloud API | `apps/api/src/common/phone-messages/whatsapp-cloud-code-sender.spec.ts`; `phone-messages.module.spec.ts` |
| 7 | boards, emulator | `apps/web/__tests__/phone-code.test.tsx`; `cdt` and `cdt android` |
| 8 | no number or code in logs | `apps/api/test/phone-verification.e2e-spec.ts::logs hold no number or code` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the migration's down step drops `PhoneVerification`. Applications sent meanwhile keep their phone; nothing else depends on the table.
