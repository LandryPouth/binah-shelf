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

## Test Plan

- API unit: `composeMail` per locale, recipient locale order, mail catalogue parity; `invalidFields` limits.
- API e2e: the shop decision email of an `en` owner (dev mail sender captured).
- Web Vitest: `errorText` (known, with params, unknown, 5xx), login form in `en`, listing form validation in `en`.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | login error by locale | `apps/web/__tests__/api-errors.test.ts::INVALID_CREDENTIALS in en and fr` |
| 2 | validation with limits | `apps/web/__tests__/listing-form.test.tsx::server charLength in English`; `apps/api/src/common/errors/validation.spec.ts::limits` |
| 3 | unknown code | `apps/web/__tests__/api-errors.test.ts::unknown code shows generic with request id` |
| 4 | shop decision email in English | `apps/api/src/shops/shop-decision-mail.spec.ts::en owner gets English mail` |
| 4b | every email link prefixed | `apps/api/src/common/mail/templates.spec.ts::webLink always carries the locale prefix` |
| 5 | reset email from /en | `apps/api/src/identity/account-emails.service.spec.ts::no locale uses request language` |
| 6 | mail catalogue parity | `apps/api/src/common/mail/messages.spec.ts::fr and en have the same keys and arguments` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; no data change.
