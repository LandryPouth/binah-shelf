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
- **Research (NEEDS RESEARCH of the spec), 01/12/2026, one source each:**
  - Send payload of an authentication template with a copy-code button: `POST https://graph.facebook.com/<version>/<phone-number-id>/messages`, `type: template`, `template.name`, `language.code`, a `body` component with the code as text parameter and a `button` component `sub_type: url`, `index: "0"` with the code again (the code appears twice, at most 15 characters). Source: https://developers.facebook.com/docs/whatsapp/business-management-api/authentication-templates/copy-code-button-authentication-templates (read 01/12/2026). Pinned in `whatsapp-cloud-code-sender.spec.ts`; Graph version `v23.0` in one constant.
  - Errors: Meta returns them « synchronously as a Graph API response, asynchronously via webhook, or both »; the page does not split them. Mapped here from the send response: 131026 → `NOT_ON_WHATSAPP`; 131030 (not in the test number's allowed list), 131021 → `INVALID_NUMBER`; 131000, 131016, 130429, 131056, any 5xx or network failure → `PROVIDER_UNAVAILABLE`; our own timeout → `PROVIDER_TIMEOUT` (review 1); everything else (190 token, 368 account, 132000/132001 template, 100/131009 parameters) → `PROVIDER_REFUSED`. Source: https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes (read 01/12/2026). The asynchronous ones are 03-06's.
  - Price: per delivered message since July 2025; Cameroon has no rate of its own and is billed at the « Rest of Africa » authentication rate (the number is in Meta's rate-card file, not on the page); no free tier for authentication messages (the 1 000 free messages are service messages). Source: https://developers.facebook.com/docs/whatsapp/pricing (read 01/12/2026, page effective 01/10/2026). The exact USD rate must be read from the rate card before the pilot (human to-do).
  - Test number recipient limit: not stated on https://developers.facebook.com/docs/whatsapp/cloud-api/get-started (read 01/12/2026); the dashboard's « To » list is the limit (historically 5 numbers). Sending to another number answers 131030 → « WhatsApp refuse ce numéro ».
- **Hash: HMAC-SHA-256 under `PHONE_CODE_PEPPER`, over account id, number and code** (`code-rules.ts`): a stolen row is useless for another account or number; comparison with `timingSafeEqual`. Production without a pepper of 32+ characters refuses to start; development and tests use a fixed dev pepper.
- **Only the account's latest sent code counts.** Rows are kept (the limits count them). `check` reads the latest row whose send succeeded (`sentAt`): a send still in flight, or one that failed, hides nothing, and the previous live code keeps working (review 1). Once a send succeeds it kills only the codes created before it (`createdAt <` its own, taken after the locks), so two sends finishing out of order never kill the newer code (review 1). A replaced code typed later answers 410 without costing a try of the live one (spec edge case « two tabs »).
- **What counts against the limits:** every code sent or being sent, a code refused for the number (`NOT_ON_WHATSAPP`, `INVALID_NUMBER`: it may have cost a message), and a timeout (`PROVIDER_TIMEOUT`: Meta may have delivered it; review 1). A clear refusal or an unreachable provider (`PROVIDER_UNAVAILABLE`, `PROVIDER_REFUSED`: no message left) is not counted. A failed send keeps its row, dead, with its `failure` (the callback reads it); the 503 says « Réessayez dans un instant ».
- **« Renvoyer » after 60 s applies to the same number;** « Changer de numéro » to another one is bounded by the hourly cap only (otherwise a typo locks the seller out for a minute). Answers: 429 `RESEND_TOO_SOON`, 429 `TOO_MANY_CODES` (account) and 429 `NUMBER_TOO_MANY_CODES` (number), all with `details.retryAfter` in seconds.
- **5 codes an hour to one number, every account together (review 1),** under a second advisory lock per number, always taken after the account's (no deadlock), with the index `(phoneE164, createdAt)`. A code is sent only to an account whose email is confirmed (403 `EMAIL_NOT_CONFIRMED`, the gate the application already has). Remaining cost risk: an attacker with many confirmed emails can still make a number receive 5 messages an hour (120 a day), and spread over numbers is bounded only by the per-address limit and the cost of confirmed accounts; Meta bills each delivered message. To revisit with the « Rest of Africa » rate before the pilot (human to-do).
- **Tries are counted before the answer** by a conditional update (`attempts < 3`), so concurrent wrong codes never get more than 3 answers (`wrong codes at once` e2e).
- **Per-address limit:** 10 codes asked and 10 callbacks a minute, 30 codes typed a minute, per client address (`@Throttle`; `PHONE_CODE_IP_LIMIT_ISSUE`, `_CHECK`, `_CALLBACK` lift one route each, for the e2e suite only — review 1: one variable no longer lifts all three).
- **Dev transport plays the failures:** a number ending in `0000` answers « pas de WhatsApp », in `9999` « WhatsApp ne répond pas », so the code step's states are testable without Meta. Only in `DevPhoneCodeSender`, refused outside development and tests.
- **Half a Cloud API configuration is refused everywhere** (not silently the dev transport); the error names the variables, never a value.
- **« Être rappelé par l'équipe »** (`POST /v1/phone-verifications/callback`): an `AuditEntry` `PHONE_CALLBACK_REQUESTED` (subject the account, `after.phone` in E.164, read by the guichet in 03-04). Review 1: confirmed email only (403); only for a number whose latest send by this account in the last 24 h failed for lack of WhatsApp or WhatsApp down/timed out, else 409 `CALLBACK_NOT_NEEDED`; one number a day per account: the same number again changes nothing, another number replaces it. The journal is append-only (rule D1), so « replaces » is a new line with `before.phone` (the old number) and `after.phone`; the guichet reads the latest. The answer is 200 `{ phoneMasked, replaced }`, never a silent drop.
- **`PHONE_IN_USE` only against an approved shop of another account**, as the spec's edge case says; two pending applications with one number both reach the guichet. Review 1: approval re-checks it in its transaction (409 `PHONE_IN_USE`, nothing changed, like `OWNER_GONE`), and the partial unique index `Store_phone_approved_key` (`Store(phone) WHERE status = 'APPROVED'`, Prisma preview `partialIndexes`) settles two approvals at once; it also serves the application's lookup.
- **The number rule lives twice, checked alike:** `apps/api/src/phone-verification/phone-number.ts` (enforced) and `packages/shared/src/phone.ts` (the web form), with an agreement test in `phone-number.spec.ts`, as 03-01 did for the shop text rules.
- **Dependency rules:** `phone-verification-public-only` added; `shops-no-catalog` lets shops reach `phone-verification/public` (the approved boundary); the e2e folder `test/phone-verification/` may swap the sender for the dev one with a captured terminal.
- **Personal data kept no longer than read (review 1):** deleting an account deletes its rows (`AccountDeletionHooks`, the hook registered by `PhoneVerificationModule`); the daily job `phone-verification-cleanup` deletes unverified rows older than 24 h (not « past expiry »: the limits read the last hour and the callback the last 24 h) and verifications older than 30 days.
- **The verified number survives a reload (review 1):** `GET /v1/phone-verifications` gives the account its own number verified within 30 days (whole: its owner typed it), so `/sell/onboarding` shows « Votre numéro est vérifié » without spending a code. The step is disabled, with a line saying why, while the email is unconfirmed.
- **The OpenAPI export is not a server (CI fix):** with no NODE_ENV it runs as development (`src/openapi/not-served.ts`, imported by `export.ts` only), so it needs no WhatsApp token or pepper; the real server keeps counting an unset NODE_ENV as production and refusing to start without them. Chosen over export-only placeholder secrets, which would be fake tokens.
- **The web step lives in the bare 03-01 form** under name, city and district, as a section (not the board's desktop dialog: the spec places it in the onboarding page). 03-03 mounts it in its stepper; 03-06 owns it afterwards.

## Test Plan

- TDD: unit for phone normalisation and the limit rules (clock injected); e2e for criteria 1–5; unit with stubbed `fetch` for criterion 6.
- Web Vitest: the step's states and the countdown (fake timers).
- Browser: `cdt` at 390 and 1440 px; `cdt android` for paste and keyboard, emulator closed afterwards.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | dev code, hash only | `apps/api/test/phone-verification/phone-verification.e2e-spec.ts::dev sender prints the code, the database holds its hash`; `phone-messages.module.spec.ts::DevPhoneCodeSender` |
| 2 | right code, single use | `apps/api/test/phone-verification/phone-verification.e2e-spec.ts::right code verifies once` |
| 3 | 3 tries | `…phone-verification.e2e-spec.ts::three wrong codes kill the code`, `::wrong codes at once` |
| 4 | expiry, hourly, resend | `…phone-verification.e2e-spec.ts::expiry, hourly limit and resend delay`, `::a timeout counts`, `::5 codes an hour to one number`, `::sends that finish out of order`, `::the live code keeps working while a new send is in flight`; `src/phone-verification/code-rules.spec.ts` |
| 5 | application gate | `apps/api/test/shops.e2e-spec.ts::an application needs its phone verified by its owner`, `::a number an approved shop of another account has is refused`, `::two pending applications with one number`, `::two approvals at once`; `…phone-verification.e2e-spec.ts::verified through the code, the application is accepted` |
| 6 | production, Cloud API | `apps/api/src/common/phone-messages/whatsapp-cloud-code-sender.spec.ts`; `phone-messages.module.spec.ts`; `code-rules.spec.ts::phoneCodePepper` |
| 7 | boards, emulator | `apps/web/__tests__/phone-code.test.tsx`; `cdt` at 390 and 1440 |
| 8 | no number or code in logs | `…phone-verification.e2e-spec.ts::logs hold no number or code` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the migration's down step drops `PhoneVerification`. Applications sent meanwhile keep their phone; nothing else depends on the table.
