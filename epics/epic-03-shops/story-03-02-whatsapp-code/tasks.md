# Tasks — Story 03-02

## Status

in-progress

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
- [ ] (later) Read the « Rest of Africa » authentication rate in Meta's rate card (https://developers.facebook.com/docs/whatsapp/pricing) and record the cost per code for the pilot
- [ ] (later) Try one code on a real phone with Meta's test number (recipient added in the app dashboard) and on the Android emulator (paste from WhatsApp, numeric keyboard)

## Result

- API: `common/phone-messages` (the `PhoneCodeSender` adapter, `DevPhoneCodeSender`, `WhatsAppCloudCodeSender`, env selection), `phone-verification` (routes `POST /v1/phone-verifications`, `/check`, `/callback`; `PhoneVerifications` in `public/`), table `PhoneVerification` (migration `20261201190000_phone_verifications` + rollback, tested on `binah_e0302`: down then deploy again). `shops`: the application requires `phone`, verified by its owner within 30 days (409 `PHONE_NOT_VERIFIED`), never an approved shop's number of another account (409 `PHONE_IN_USE`), stored in `Store.phone` as E.164.
- Web: `components/onboarding/phone-code-step.tsx` and `code-boxes.tsx` mounted in the 03-01 form (`shop-application-form.tsx`), `lib/phone-verification.ts`, `phoneCode` messages (sent to the browser with the `onboarding` segment). Shared: `packages/shared/src/phone.ts`.
- TDD red → green: `phone-number.spec.ts`, `code-rules.spec.ts`, `phone-messages.module.spec.ts`, `whatsapp-cloud-code-sender.spec.ts` written first and run red (missing modules), then green. Mutation checks on the e2e: allowing a 4th try (`attempts <= 3`, dead-state check removed) turns `three wrong codes kill the code` and `wrong codes at once` red; removing the `isVerified` gate turns `an application needs its phone verified by its owner` red; both restored green.
- Browser (`cdt`, servers on 4120/3120 started and stopped in one `heavy` run): at 390 and 1440, the number, the code step (masked number, WhatsApp note, six boxes, countdown), a wrong code (« Encore 2 essais. »), a pasted right code (« Votre numéro est vérifié. »), no WhatsApp (`…0000`), « Être rappelé par l'équipe » (one journal line), a dead code after 3 wrong tries, the hourly cap (« Réessayez dans 60 min »). The code field has `inputmode=numeric`, `autocomplete=one-time-code`. The API log held no full number (`grep` of the numbers used: 0) and only the dev sender's `[code]` lines. Screenshots in the session scratchpad, not committed.
- Not done: the Android-emulator pass of criterion 7 (marked `[~]`, human to-do above).

### Rollback Notes

- Revert the story's commits; then on each database where the migration ran: `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f apps/api/prisma/rollbacks/20261201190000_phone_verifications.down.sql` (drops `PhoneVerification` and forgets the migration; tested on `binah_e0302`). Lossy: every code and verification goes; applications already sent keep `Store.phone`.
- Config: the API reads `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME`, `PHONE_CODE_PEPPER`, `PHONE_CODE_IP_LIMIT`; after a revert they are ignored.
- Web: after a revert the 03-01 form sends no phone, which matches the reverted API.
