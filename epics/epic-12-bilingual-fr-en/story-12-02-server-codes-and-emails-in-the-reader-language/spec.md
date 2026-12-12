# Story 12-02 — Server errors and emails in the reader's language

## User Value

A reader on `/en` who mistypes their password, or a seller whose copy is refused by a rule, reads the reason in English; on `/fr`, in French — whatever language the API's own `message` is written in. A seller whose shop is approved gets the email in the language of their account. The API speaks in stable codes; the web and the email catalogue say them.

**Must land first:** story 12-01 (`User.locale`, `en.json`, `[locale]`).

## Requirements

- R1 — Errors: the web never displays `error.message` from the API. One function, `apps/web/lib/api-errors.ts` `errorText(t, body)`, turns `{ code, details }` into a sentence from the `errors` namespace (`errors.<CODE>`, ICU parameters from `details`, e.g. `QUANTITY_UNAVAILABLE` with `{available}`), falling back to `errors.generic` with the request id. Every place that today reads a code by hand (`account-client.ts`, `photo-upload.ts`, `phone-verification.ts`, `account-emails-client.ts`, `seller-listings-server.ts`, `search.ts`, the forms' toasts) goes through it.
- R2 — Validation: `VALIDATION_FAILED`'s `details` (`{ field, rules }[]`) is said per field from `validation.<rule>` (`isNotEmpty`, `maxLength`, `isEnum`, `charLength`…) with the field's label from the form's own namespace; the constraint's limits travel in `details` (`{ field, rules, limits? }`) when a message needs them (« 500 caractères au plus » / « at most 500 characters »).
- R3 — API side: every `ApiError` code and every `DEFAULTS` code is listed once in `apps/api/src/common/errors/error-codes.ts` (a `const` tuple, exported to `@binah/shared` for the web through the generated client or a shared constant); `ApiErrorDetailDto.message` is documented as « French, for logs and API clients; the web renders `code` ».
- R4 — Emails: `apps/api/src/common/mail/messages/{fr,en}.json` (ICU, one key per email: subject, line, button) and `composeMail(to, locale, key, params)`; `<html lang>` of the email follows the locale. Recipient's language: `User.locale`; if null, the `Accept-Language` of the request that caused the email (sign-up, password reset); else `fr`. Covers the account emails (`identity/account-emails.service.ts`: confirmation, reset, email change) and the shop decision (`shops/shop-decision-mail.ts`).
- R5 — Every link the API sends carries the recipient's locale prefix (`/fr/…` or `/en/…`, owner 2026-12-11: no unprefixed URL): `webLink(path, locale)` in `common/mail/templates.ts` is the one builder, used by emails now and by epic 11's WhatsApp messages later (`/en/reset-password?…` for an English account).
- R6 — Rule for later senders (epic 07's order emails, epic 11's WhatsApp notifications): a message is stored or queued as a key plus parameters and rendered in the recipient's locale at send time, never as a sentence. Written in `docs/conventions.md` (« Messages to a user »).

## Acceptance Criteria

- [ ] Given `/en/login` and a wrong password, When the API answers 401 `INVALID_CREDENTIALS` with its French `message`, Then the form shows the English sentence of `errors.INVALID_CREDENTIALS`; on `/fr/login`, the French one.
- [ ] Given `/en/seller/books/new` and a description over 500 characters, When the API answers `VALIDATION_FAILED` with `{ field: "description", rules: ["listingText"], limits: { min: 1, max: 500 } }` (the copy's own rule, review round 1), Then the field says « Between 1 and 500 visible characters. »
- [ ] Given an unknown code from the API, When the web renders it, Then `errors.generic` shows with the request id, never the API's French `message`.
- [ ] Given a seller whose account has `locale = en`, When the owner approves their shop, Then the queued email has an English subject, line and button, `<html lang="en">`, and a link under `/en/`.
- [ ] Given a seller whose account has `locale = fr` (or none), When any email is composed, Then every link starts with `<FRONTEND_URL>/fr/`; no email link is unprefixed.
- [ ] Given a reader without `locale` who asks for a password reset from `/en/forgot-password`, When the email is composed, Then it is in English.
- [ ] Given `fr.json` and `en.json` of the mail catalogue, When the API tests run, Then both have the same keys and ICU arguments (spec).

## Edge Cases

- `details` carrying user input: never interpolated raw into HTML (React escapes; email templates escape as today).
- A 5xx: always `errors.generic` with the request id.
- The dev mail sender prints the rendered locale.

## Out of Scope

- The CI check that every code of `error-codes.ts` has an `errors.*` key (12-07); WhatsApp sends (epic 11); every screen's other words (12-03).
