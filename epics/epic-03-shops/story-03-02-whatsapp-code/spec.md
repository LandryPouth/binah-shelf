# Story 03-02 — Le numéro vérifié par un code WhatsApp

## User Value

Before a shop application can be sent, the bookseller proves they hold the shop's phone number: Binah Shelf sends a 6-digit code on WhatsApp, they type it, the number is verified. In development the code appears in the API terminal, so the whole flow runs without a Meta account. The sending sits behind an adapter that will take SMS later without touching the flow.

**Must land first:** story 03-01.

## Requirements

- Adapter `common/phone-messages` (pattern of `common/mail`):
  - abstract `PhoneCodeSender.sendCode(phoneE164, code, locale)` → resolves when the provider accepted the message, rejects with `PhoneDeliveryError` (`code` constant: `NOT_ON_WHATSAPP`, `INVALID_NUMBER`, `PROVIDER_UNAVAILABLE`, `PROVIDER_REFUSED`), never the number or the code in its message;
  - `DevPhoneCodeSender`: writes `[code] +237 6•• •• •• 21 → 471905` beside the logger (like `DevMailSender`), refused outside development and tests;
  - `WhatsAppCloudCodeSender`: Meta Graph API, the authentication template named by `WHATSAPP_TEMPLATE_NAME`, from `WHATSAPP_PHONE_NUMBER_ID` with `WHATSAPP_ACCESS_TOKEN`, a request timeout, Meta's error codes mapped to the constants above;
  - the module picks Cloud API when the three variables are set, the dev sender otherwise in development; production without them refuses to start.
- Module `phone-verification`, table `PhoneVerification` (one migration): `userId`, `phoneE164`, `codeHash` (SHA-256 with a server pepper, never the code), `providerMessageId` (nullable, Meta's `wamid`), `expiresAt`, `attempts`, `consumedAt`, `createdAt`, `verifiedAt`.
  - `POST /v1/phone-verifications` {phone} (signed in): normalises to E.164 (Cameroon `+237` and 9 digits starting with 6 or 2; others → 400 `INVALID_PHONE`), creates a code, replaces any live one of the account, sends it. Answers `{ phoneMasked, expiresAt, resendAfter }`.
  - `POST /v1/phone-verifications/check` {code}: right code → `verifiedAt` set, the code consumed; wrong → 422 `CODE_INVALID` with `attemptsLeft`; expired, consumed or 3 wrong tries → 410 `CODE_DEAD`.
  - limits from the boards: code valid **10 minutes**, **3 tries** per code, **3 codes per hour** per account (429 `TOO_MANY_CODES` with `retryAfter`), « Renvoyer » allowed after **60 s** (429 before); a per-IP limit on both routes (the API's throttler).
  - `phone-verification/public` exports `isVerified(userId, phoneE164)`: a verification of that number by that account, less than 30 days old.
- `shops`: the application gets `phone`; sending it (`POST /v1/shop-application`, and 03-03's « Envoyer ») requires `isVerified` for that phone → otherwise 409 `PHONE_NOT_VERIFIED`. Changing the phone after verification requires a new code.
- Web, boards Code-whatsapp, Code-whatsapp-mobile, Code-whatsapp-etats-mobile, as a step of `/sell/onboarding`:
  - the number field (+237), then « Le code est sur WhatsApp. », « Envoyé au <masked number> », « Pas le bon numéro ? » / « Changer de numéro »;
  - six boxes, checked at the 6th digit (and with Entrée on desktop), paste and the phone's one-time-code autofill (`autocomplete="one-time-code"`, `inputmode="numeric"`);
  - « Valide 10 minutes. », « Renvoyer sur WhatsApp · 0:42 » countdown;
  - failure states: « Ce code ne correspond pas. Encore N essais. »; « Ce code ne marche plus. » with « Recevoir un nouveau code », « Changer de numéro » and « 3 codes par heure au maximum, pour protéger votre compte. »; « Ce numéro n'a pas WhatsApp. » with « Utiliser un autre numéro » and « Être rappelé par l'équipe ».

Decision (human, 01/12/2026): the verified number is **the shop's contact number** (the one the seller is reached on for orders). It is never public; admins see it. The Mobile Money payout number comes later (epics 08–09, rule A7) and reuses this adapter.

Decision (human, 01/12/2026): **the signed Meta webhook is built in this epic**, in its own story 03-06 (child of this one). Here, « Ce numéro n'a pas WhatsApp » shows when the send call itself is refused; 03-06 adds the asynchronous failure and the delivery statuses. So that 03-06 can match Meta's events to a code, this story stores the message id Meta returns (`providerMessageId`, the `wamid`) on the `PhoneVerification` row.

Decision (human, 01/12/2026): **Meta's WhatsApp Cloud API directly**, with no intermediary.

« Être rappelé par l'équipe »: records a callback request (an `AuditEntry` `PHONE_CALLBACK_REQUESTED` the admin sees in 03-04) and says « L'équipe vous rappelle sous 24 h. » *(delay confirmed by the human, 01/12/2026)*

NEEDS RESEARCH (at story start, one source each, URL + date in `## Decisions`): the authentication-template send payload and its copy-code button; which errors the send call returns synchronously (the asynchronous ones are 03-06's); Meta's current price per authentication message in Cameroon; the test number's recipient limit.

Code rules confirmed by the human (01/12/2026): as on the boards, and 60 s before « Renvoyer ».

## Acceptance Criteria

- [x] Given dev with no Meta variables, when a reader asks for a code for `6 99 12 40 21`, then the API terminal shows the masked number and the code, the database holds only its hash, and the response holds neither.
- [x] Given a live code, when the right 6 digits are sent, then the number is verified and the same code sent again answers 410 `CODE_DEAD`.
- [x] Given a live code, when 3 wrong codes are sent, then each answers 422 with 2, 1, then 0 tries left, and the right code afterwards answers 410.
- [x] Given a code created 10 minutes ago, when it is sent, then 410; given 3 codes in the last hour, when a 4th is asked, then 429 `TOO_MANY_CODES`; given a code 30 s old, when « Renvoyer » is asked, then 429.
- [x] Given an application whose phone is not verified by its owner, when it is sent, then 409 `PHONE_NOT_VERIFIED`; once verified, it is accepted.
- [x] Given `NODE_ENV=production` without the WhatsApp variables, when the API starts, then it refuses with a message naming them; given them set and a stubbed Graph API, when a code is sent, then the request uses the template, the number and the code, and a Meta refusal maps to the stable constants.
- [~] Given the step at 390 px and 1440 px, when rendered, then it matches the Code-whatsapp boards (input, countdown, wrong code, dead code, no WhatsApp) and on the Android emulator the code can be pasted and the keyboard is numeric. *(390 and 1440 checked with `cdt` on every state, paste and the numeric/one-time-code attributes proven in the page and in `phone-code.test.tsx`; the Android-emulator pass is deferred to the human to-do in tasks.md: the coordinator asked for the desktop `cdt` check only)*
- [x] Given logs during the whole flow, when inspected, then no full number and no code appear (only `DevPhoneCodeSender`'s line in dev).

## Edge Cases

- Two tabs asking codes → the newest replaces the older; the older answers 410.
- A number already verified by another account for an approved shop → allowed to verify, refused at application (one shop per number, 409 `PHONE_IN_USE`).
- Meta down or slow → 503 `PHONE_PROVIDER_UNAVAILABLE` with « Réessayez dans un instant. », the code not counted against the hourly limit.
- Numbers typed with spaces, dots, `00237` or `+237` → the same E.164.

## UX

Boards Code-whatsapp, Code-whatsapp-mobile, Code-whatsapp-etats-mobile (desktop sits in the onboarding page instead of the board's « Réglages · Versements » header). Toasts board for the provider-down error.

## Out of Scope

- The Meta webhook and delivery statuses (story 03-06); notification messages (epic 11); SMS transport (later); the payout number (epics 08–09).
