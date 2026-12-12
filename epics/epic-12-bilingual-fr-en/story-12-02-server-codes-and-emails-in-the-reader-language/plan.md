# Plan — Story 12-02

## Implementation Context

Likely files:
- `apps/api/src/common/errors/{api-error,validation,error-codes}.ts` (+ specs), every `new ApiError(` site only if its code is missing from the list (no message change needed);
- `apps/api/src/common/mail/{templates,messages/fr.json,messages/en.json,mail-locale}.ts`, `apps/api/src/identity/account-emails.service.ts`, `apps/api/src/shops/{shop-decision-mail,shop-review.service}.ts`;
- `apps/web/lib/{api-errors,account-client,photo-upload,phone-verification,account-emails-client,seller-listings-server,search}.ts`, the forms that show a server error (`components/auth/*`, `components/sell/*`, `components/seller/*`, `components/onboarding/*`);
- `apps/web/messages/{fr,en}.json` (`errors`, `validation`); `docs/conventions.md`.

Search anchors: `new ApiError(`, `DEFAULTS`, `invalidFields`, `composeMail(`, `shopDecisionMail`, `error?.code`, `body.error?.code`, `webLink(`.

Execution mode: `STANDARD` (no migration, no permission change; reads `User.locale` through `identity`'s own services and `shops`' existing owner read). Scout pre-step: `no`.

Avoid: changing any error's HTTP status or code; the other namespaces of `en.json` (12-03).

Validation focus: no web path displays `error.message`; both mail catalogues equal; the recipient's locale order.

## Technical Notes

- `limits` for validation: read from the class-validator metadata in `invalidFields` (`maxLength`, `charLength` of `common/validation/char-length.ts`), never the value sent.
- ICU in the API: `intl-messageformat` (already a dependency of next-intl's tree; add it to `apps/api` at the version the web resolves).

## Decisions

- **The API keeps its French `message`**: logs, Swagger and API clients read it; the web renders the code. Removing it would break the shape `{ code, message }` every e2e asserts.
- **Links carry the locale prefix** — owner, 2026-12-11 (`/fr/…` and `/en/…` everywhere): `webLink(path, locale)` is the only builder of a link sent to a user.
- **Email catalogue in the API, not shared with the web**: the web catalogue is client-shaped (zones); emails have their own keys and are rendered where they are sent.

- **Clients that already map a code to their own words keep them** (`auth-client.ts`, `account-client.ts`, `photo-upload.ts`, `phone-verification.ts`…): they never showed `message`, and their words fit their form better than a catalogue sentence. Every place that displayed the API's `message` (cart, add to cart, checkout, delivery settings) now goes through `errorText`; `grep` finds no `error.message` read left in `apps/web`.
- **`ApiFailure` replaces `message` in the clients' results** (`lib/cart.ts`, `lib/checkout.ts`, `lib/seller-delivery.ts`): code, details, request id and status; `readApiFailure(body, status)` is the one reader.
- **A sentence that cannot be said is generic**: an unknown code, a 5xx, or a code whose ICU value did not come in `details` gives `errors.generic` with the request id (`errors.genericNoReference` when the answer had none).
- **The code list lives twice** (`apps/api/src/common/errors/error-codes.ts` and `@binah/shared` `API_ERROR_CODES`), kept equal by `error-codes.spec.ts`, which also scans `src` so a new `new ApiError(…, 'CODE', …)` fails until listed. The API does not import `@binah/shared` at runtime (its build has `rootDir: src`), as the other shared rules already do.
- **Validation limits from the metadata**: `invalidFields` reads the class-validator metadata of the target (`validationError: { target: true, value: false }`), never the value sent. Delivery rules the API checks itself (`districtsMissing`, `weekdayTwice`, `closesAfterOpens`, `pauseDates`, `restOfCityNoDistricts`) now name their own rule first in `rules`, so the web says them in the reader's language.
- **Listing form**: a server refusal of a copy field shows `validationText` (with its limit) in place of the form's own key, for the new form and the editor; the client's checks keep their words.
- **Emails**: existing accounts' language is read by email at send time; account deletion passes the locale read before erasure; the password reset and the social link use the request's `Accept-Language` when the account has none (or does not exist). The dev mail sender prints `(fr)` / `(en)`.

## Test Plan

- API unit: `composeMail` per locale, recipient locale order, mail catalogue parity; `invalidFields` limits.
- API e2e: the shop decision email of an `en` owner (dev mail sender captured).
- Web Vitest: `errorText` (known, with params, unknown, 5xx), login form in `en`, listing form validation in `en`.

## Acceptance Traceability

1. `apps/web/__tests__/auth-modal.test.tsx::on /en, wrong credentials read in English, never the API's French message (story 12-02, criterion 1)`; `apps/web/__tests__/auth-modal.test.tsx::wrong credentials and the rate limit read in French`; `apps/web/__tests__/api-errors.test.ts::INVALID_CREDENTIALS reads in English on /en and in French on /fr, never the API's message` (also seen in the browser with `cdt`, signed out)
2. `apps/web/__tests__/listing-form.test.tsx::a server refusal reads in the page's language with its limit: an /en page says the description's 500 (story 12-02, R2)`; `apps/api/src/common/errors/validation.spec.ts::limits: the constraint of a length rule travels with it, never the value sent`; `apps/api/src/listings/listing-copy-refusal.spec.ts::a copy description of 501 characters: `listingText` carries its bounds, so the web can say « 500 at most »`
3. `apps/web/__tests__/api-errors.test.ts::an unknown code says the generic sentence with the request id`
4. `apps/api/test/shop-review.e2e-spec.ts::an owner whose account is in English hears the decision in English, under /en/ (story 12-02)`; `` apps/api/src/shops/shop-decision-mail.spec.ts::en owner gets English mail: subject, line, button, `<html lang="en">`, a link under /en/ ``
5. `apps/api/src/common/mail/templates.spec.ts::no email link is unprefixed: every key in every language, with a link built by webLink`; `apps/api/src/identity/account-emails.service.spec.ts::every account email, in each language, links under its language prefix`
6. `apps/api/src/identity/account-emails.service.spec.ts::no locale uses request language: a reset asked from /en for an account without one is in English`
7. `apps/api/src/common/mail/messages.spec.ts::fr and en have the same keys and arguments`

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; no data change.

## Review findings

### Round 1 — FAIL (contract / regressions) — P1: 2
- [x] P1 apps/web/lib/client-messages.ts:35 and :69 — `checkout` and `sellerSettings` segments lack the `validation` namespace (nested provider replaces messages): a refused phone at checkout and seller-settings field errors (districtsMissing, closesAfterOpens, pauseDates) show the raw key `validation.invalid` — fix: add `validation` to both segments; tests through `renderSegment` with a 400 `cameroonPhone` and a 400 `districtsMissing`; a client-messages test that every segment using `validationText` includes `validation`. — done: `validation` in both segments; tests `checkout.test.tsx` « a phone the API refuses (400 cameroonPhone) » and `seller-settings.test.tsx` « a zone the API refuses (400 districtsMissing) » render with the segment's messages only (red before); `client-messages.test.ts` lists every component calling `validationText` and checks its segment carries `validation`.
- [x] P1 apps/api/src/listings/listing-rules.ts:31 / apps/web copy-fields — the API refuses description/sellerRef with rule `listingText` `[max]`, unknown to `BOUNDS` and the catalogue: the form now says « Valeur invalide. » instead of « 500 caractères au plus. » (criterion 2 not held; its test feeds a hand-written `charLength` payload) — fix: `listingText: ([max]) => ({ max })` in BOUNDS + `validation.listingText` fr/en (or keep the form's own key when no rule is known); test payload built from what `invalidFields` returns for the real ListingCopyDto (API unit test: 501-char description → rules/limits); browser check of `/en/seller/books/new`. — done: `listingText: ([max]) => ({ min: 1, max })` in BOUNDS (apps/api/src/common/errors/validation.ts); `validation.listingText` fr « Entre {min} et {max} caractères visibles. » / en « Between {min} and {max} visible characters. »; API unit test on the real ListingCopyDto (validation.spec.ts « on a real DTO », red before; moved to `src/listings/listing-copy-refusal.spec.ts` at closure: lint:deps `listings-public-only` refuses common/errors reading a listings DTO) and e2e `seller-listings.e2e-spec.ts` « price, quantity, defects and reference rules » checks the real answer; `listing-form.test.tsx` now feeds that exact payload. Browser: see tasks.md Result (not signed in).
- [x] P2 auth.controller.ts:181, social.controller.ts:139 — password reset / social link email language comes from the browser's Accept-Language, not the page — fix: send the page `locale` in the body of `password/forgot` and `social/email` (optional DTO field, Accept-Language fallback), as `register` does; test. — done: optional `locale` (fr|en) in ForgotPasswordDto and SocialEmailDto, used before Accept-Language; the forms send `useLocale()`; e2e `password-reset.e2e-spec.ts` and `social.e2e-spec.ts` « …sent in the body, not the browser’s Accept-Language » (red before) + « not fr or en is refused »; web `account-emails.test.tsx` and `social-buttons.test.tsx` « on /en the link is asked in English »; OpenAPI and client regenerated.
- [x] P2 validation.charLength / validation.length always say « At most {max} » even when the minimum failed (CharLength(1,…), REVIEW_REASON_MIN, PASSWORD_MIN) — fix: ICU select on min (or the API puts only the violated bound in limits); test with an empty value. — done: `charLength` and `length` are ICU plurals on `min` (=0: « At most {max} »; else « Between {min} and {max} »), fr and en; `api-errors.test.ts` « a length with a minimum says both bounds ».
- [x] P3 errors.CART_CHANGED / SHOP_PAUSED dropped the new total (`details.booksXaf`) and the pause end (`details.until`) — fix: use them in the catalogue (fr/en). — CART_CHANGED done: « …ses livres font maintenant {booksXaf, number} F » / « …come to {booksXaf, number} FCFA », checkout test asserts 13 500 F. SHOP_PAUSED `[~]`: the cart's SHOP_PAUSED carries no `until`, and at checkout the page reloads and its summary already says « En pause jusqu’au … » from the shop's options; a required `{until}` would turn the cart's sentence generic.
- [x] P3 tasks.md Result stale (« Not committed yet… ») and the test-seller password note — fix the Result line. — done: Result rewritten; the signed-in browser check is replaced by the API e2e (no known test-seller password, none created).
- [x] P3 shop-review.service.ts:9 — `type MailRecipient` between imports — move below. — done: moved below the imports.
- [x] P3 mail catalogues `shopRefused` — no full stop after the closing quote — fix fr/en. — done in `shopDecisionMail`: a note without final punctuation gets a full stop (the catalogues keep « … » Vous, right when the note ends its own sentence); `shop-decision-mail.spec.ts` « a note typed without a full stop gets one ».

### Round 2 — PASS (tests / spec) — P1: 0
- [x] P2 apps/api/src/identity/account-emails.service.ts — sendPasswordChanged, sendPasswordRemoved, sendAccountDeleted, resendConfirmation use `recipientLocale(accountLocale)` without the request language (R4): an account with no locale (social sign-up, pre-12-01) acting from /en gets French — fix: pass the request locale (body `locale` from the web or Accept-Language) as `requestLocale`; a unit test per sender (null account locale + en request → English). — done: `sendPasswordChanged`, `sendPasswordRemoved`, `sendAccountDeleted`, `resendConfirmation` take `requestLocale` (account locale first); the controllers pass the body `locale` (new optional field on ChangePasswordDto, DeleteAccountDto, ResendConfirmationDto) else Accept-Language; a social sign-in reads the language of the page it started from (`localeOfPath(next)`), else the request's; the web sends the page locale (account-client, account-emails-client, 4 call sites). Tests: account-emails.service.spec.ts « an account with no language, acting from an English page, hears English » (one per sender, red before), locale-of-path.spec.ts, account.test.tsx « sends the page's language with a password change, a deletion and a resent link ».
- [~] P2 tasks.md — the signed-in `cdt` line is ticked but /en/seller/books/new and the /en/checkout phone refusal were never opened — fix: do them (dev test accounts are allowed on the dev database, memory binah-test-account-allowed) at 390 and 1440 px, or untick and reword. — not done: no dev test password is on file and the run does not create accounts or reset passwords; the `cdt` line is split, the signed-in half unticked and reworded to what proves it (API e2e of the real refusal, form test fed that payload, segment-only renders).
- [x] P2 apps/web/components/seller/settings/delivery-settings.tsx:37-42 — a bare bound (`max`, `min`, `length`) shows « At most 1440. » with no field name — fix: prefix with the field's label, or keep `errors.VALIDATION_FAILED` for bare bounds. — done: only the settings' own rules (`SETTINGS_RULES`: deliveryRule, districtsMissing, …) give a field sentence; a bare bound gives `errors.VALIDATION_FAILED`. Test: seller-settings.test.tsx « a bare bound the API refuses (400 max) gives the code's sentence ».
- [x] P3 spec.md criterion 2 wording — update to `listingText` `{min:1,max:500}` and the actual sentence. — done.
- [x] P3 criterion 1 traceability — point at a test of the login form path (auth-client / `auth` namespace). — done: auth-modal.test.tsx « on /en, wrong credentials read in English » (English messages, the API's French message ignored).
- [x] P3 validation.max/min/length — `{max, number}` formatting. — done: every bound of `validation.*` is `{max, number}` / `{min, number}`, fr and en; api-errors.test.ts « bounds read as numbers of the page's language ».
- [x] P3 client-messages.test.ts — symmetric guard: segments of `errorText` callers include `errors`. — done: « each segment whose component calls errorText carries the errors group » + the list of callers.
- [~] P3 SHOP_PAUSED drops `details.until` — accepted in round 1.
- [~] P3 `## Human to-do` — remove the leftover shop `e2e-search-same-pending` from binah2_test yourself (local action), then drop the line. — left to the owner: nothing is deleted from a database in this run; the Human to-do line stays.
- [x] P3 `length` with a min and no max falls back to « Invalid value. » (FORMATTING_ERROR in console) — fix. — done: a length rule with one bound says that bound (`minLength` / `maxLength` sentence); api-errors.test.ts « a length with only one bound says that bound ».
