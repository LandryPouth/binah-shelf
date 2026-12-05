# Tasks — Story 03-02

## Status

done

## Pre-Implementation

- [x] Check 03-01 has landed on the epic branch and the spec's assumptions are confirmed; otherwise stop
- [x] NEEDS RESEARCH items of the spec answered from Meta's docs, URL and date in `plan.md` `## Decisions`
- [x] Read boards Code-whatsapp, Code-whatsapp-mobile, Code-whatsapp-etats-mobile and `apps/api/src/common/mail/`
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing unit tests: phone normalisation, limit rules
- [x] Failing e2e: criteria 1–5, 8
- [x] `common/phone-messages`: sender, dev sender, Cloud API sender, module selection
- [x] Migration `PhoneVerification`; module `phone-verification`; dependency-cruiser rules
- [x] Application gate in `shops`; OpenAPI regenerated
- [x] Web step from the boards, all failure states

## Validation

- [ ] Commands of `plan.md` green
- [x] `cdt` at 390 px and 1440 px (desktop Chrome with mobile emulation; paste and `inputmode=numeric` / `autocomplete=one-time-code` checked in the page) — `cdt android` not run, see Result

## Human to-do

- [ ] (before: deploy) Meta prerequisites of the epic's `## Human prerequisites`, then `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME` (approved French authentication template with a copy-code button) in the API's environment; the API refuses to start in production without them
- [ ] (before: deploy) `PHONE_CODE_PEPPER` (32+ random characters, `openssl rand -base64 48`) in the API's environment; production refuses to start without it
- [ ] (before: later) Read the « Rest of Africa » authentication rate in Meta's rate card (https://developers.facebook.com/docs/whatsapp/pricing) and record the cost per code for the pilot
- [ ] (before: later) Try one code on a real phone with Meta's test number (recipient added in the app dashboard) and on the Android emulator (paste from WhatsApp, numeric keyboard)

## Result

- API: `common/phone-messages` (the `PhoneCodeSender` adapter, `DevPhoneCodeSender`, `WhatsAppCloudCodeSender`, env selection), `phone-verification` (routes `POST /v1/phone-verifications`, `/check`, `/callback`; `PhoneVerifications` in `public/`), table `PhoneVerification` (migration `20261201190000_phone_verifications` + rollback, tested on `binah_e0302`: down then deploy again). `shops`: the application requires `phone`, verified by its owner within 30 days (409 `PHONE_NOT_VERIFIED`), never an approved shop's number of another account (409 `PHONE_IN_USE`), stored in `Store.phone` as E.164.
- Web: `components/onboarding/phone-code-step.tsx` and `code-boxes.tsx` mounted in the 03-01 form (`shop-application-form.tsx`), `lib/phone-verification.ts`, `phoneCode` messages (sent to the browser with the `onboarding` segment). Shared: `packages/shared/src/phone.ts`.
- TDD red → green: `phone-number.spec.ts`, `code-rules.spec.ts`, `phone-messages.module.spec.ts`, `whatsapp-cloud-code-sender.spec.ts` written first and run red (missing modules), then green. Mutation checks on the e2e: allowing a 4th try (`attempts <= 3`, dead-state check removed) turns `three wrong codes kill the code` and `wrong codes at once` red; removing the `isVerified` gate turns `an application needs its phone verified by its owner` red; both restored green.
- Browser (`cdt`, servers on 4120/3120 started and stopped in one `heavy` run): at 390 and 1440, the number, the code step (masked number, WhatsApp note, six boxes, countdown), a wrong code (« Encore 2 essais. »), a pasted right code (« Votre numéro est vérifié. »), no WhatsApp (`…0000`), « Être rappelé par l'équipe » (one journal line), a dead code after 3 wrong tries, the hourly cap (« Réessayez dans 60 min »). The code field has `inputmode=numeric`, `autocomplete=one-time-code`. The API log held no full number (`grep` of the numbers used: 0) and only the dev sender's `[code]` lines. Screenshots in the session scratchpad, not committed.
- Not done: the Android-emulator pass of criterion 7 (marked `[~]`, human to-do above).

### Review round 1 (4 P2, 9 P3: all fixed)

- `develop` merged in (story 06-06's `AccountDeletionHooks`, `ShelfItem`); generated files regenerated, not hand-merged.
- P2 1: 5 codes an hour per number, every account together (`numberDecision`, second advisory lock per number, 429 `NUMBER_TOO_MANY_CODES`); a code and a callback need a confirmed email (403 `EMAIL_NOT_CONFIRMED`). Residual cost risk in plan.md Decisions.
- P2 2: a successful send kills only codes created before it; `now` read after the locks.
- P2 3: `AccountDeletionHooks` hook (`PhoneVerificationService.forgetAccount`), daily job `phone-verification-cleanup` (unverified > 24 h, verified > 30 days).
- P2 4: approval re-checks the number in its transaction (409 `PHONE_IN_USE`, nothing changed) and the partial unique index `Store_phone_approved_key` settles two approvals at once (P2002 → 409).
- P3: per-route IP variables; `src/app\.module` exemption removed; index `(phoneE164, createdAt)` replaces `(phoneE164, verifiedAt)`; `check` reads the latest *sent* code (`sentAt`), failures kept with `failure`; a timeout is `PROVIDER_TIMEOUT` and counts; callback gated (confirmed email, a failed send to that number in 24 h, 409 `CALLBACK_NOT_NEEDED`, another number replaces with a new journal line and `replaced: true`); Entrée never resends a refused code; `GET /v1/phone-verifications` and the step shown verified after a reload, disabled while the email is unconfirmed; « Les cases se vident au prochain chiffre tapé. » restored.
- Red → green: `code-rules.spec.ts` (`numberDecision`, `countsAgainstLimits`, `purgeCutoffs`: not exported, red), `whatsapp-cloud-code-sender.spec.ts` (timeout expected `PROVIDER_TIMEOUT`, got `PROVIDER_UNAVAILABLE`), phone e2e (`sends that finish out of order` and `the live code keeps working while a new send is in flight`: 410 instead of 200; the GET, cap, gate, callback, deletion and cleanup tests failed on the old code), `shops.e2e-spec.ts` (`two pending applications with one number`, `two approvals at once`: 500 instead of 409), web `phone-code.test.tsx` (5 red: hint copy, Entrée, initial verified, disabled, callback replaced / not needed, lib mapping) and `onboarding.test.tsx`; all green after the fixes.
- Browser recheck at 390 (`cdt`, own tab opened and closed by the script, servers on 4120/3120 in one `heavy` run): a wrong code shows « Encore 2 essais. » and « Les cases se vident au prochain chiffre tapé. »; Entrée on it sent no request (API log: one 422, then the right code's 200); after a reload the step reads « Votre numéro est vérifié. » from `GET /v1/phone-verifications`, with no code asked (one `POST` in the log). No full number in the API log.
- Migration: `20261201190000_phone_verifications` edited (not merged yet): `sentAt`, `failure` (CHECK), `PhoneVerification_sent_or_failed`, the new index, `Store_phone_approved_key`; rollback drops the Store index too. On `binah_e0302` and `binah_e0302_test` the already-applied first version was brought level by an additive script (columns, CHECKs, indexes), then `migrate deploy` (06-06's `shelf_items`). The edited rollback was retested down and up on `binah_e0302` by the human (02/12 ~01:10: DROP INDEX, DROP TABLE, DELETE 1, then `migrate deploy` reapplied `20261201190000`), the guard refusing `DROP TABLE` to the agent.

### CI fix: the OpenAPI export without production secrets

- Cause: `api:check` runs `apps/api/dist/openapi/export.js`, which boots `AppModule`. In CI there is no NODE_ENV and no `apps/api/.env`, so the app counts as production and `PhoneMessagesModule` refuses to start without `WHATSAPP_*` (the pepper would have refused next). Locally Nest's `ConfigModule` read `apps/api/.env` (NODE_ENV=development) from the export's working directory, which hid it.
- Fix: `src/openapi/not-served.ts`, imported first by `export.ts`, runs the export as development when NODE_ENV is unset (it never serves, sends nor hashes); `main.ts` is untouched, so the server still refuses to start without its secrets (checked: `dist/main.js` with no NODE_ENV and no .env exits on the WhatsApp variables). No WhatsApp token or pepper added anywhere. `scripts/openapi-export.mjs` runs the export from an empty directory, as CI does (api:check uses it; the existing JWT and mail placeholders moved there unchanged).
- Red → green: `scripts/api-check.test.mjs::the OpenAPI export boots the app without production secrets` failed on « WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_TEMPLATE_NAME are missing », passes after.

### Rollback Notes

- Revert the story's commits; then on each database where the migration ran: `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f apps/api/prisma/rollbacks/20261201190000_phone_verifications.down.sql` (drops `Store_phone_approved_key` and `PhoneVerification`, forgets the migration; both versions tested down and up on `binah_e0302`). Lossy: every code and verification goes; applications already sent keep `Store.phone`.
- Config: the API reads `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME`, `PHONE_CODE_PEPPER`, `PHONE_CODE_IP_LIMIT_ISSUE` / `_CHECK` / `_CALLBACK`; after a revert they are ignored.
- Web: after a revert the 03-01 form sends no phone, which matches the reverted API.
