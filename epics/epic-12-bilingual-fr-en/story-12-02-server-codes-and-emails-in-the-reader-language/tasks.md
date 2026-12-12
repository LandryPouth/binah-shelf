# Tasks — Story 12-02

## Status: in-progress

## Pre-Implementation

- [x] Story 12-01 landed on `develop`; otherwise stop
- [x] List every `new ApiError(` code and every web site that reads `error.code` or `error.message`

## Implementation

- [x] Failing tests: `errorText`, mail parity, recipient locale, `en` shop decision email
- [x] `error-codes.ts`; validation `limits`
- [x] `errors` / `validation` namespaces in `fr.json` and `en.json`; `lib/api-errors.ts`; every call site moved to it
- [x] Mail catalogue fr/en, `composeMail` with locale, links under the locale; account emails and shop decision
- [x] `docs/conventions.md` « Messages to a user »

## Validation

- [ ] Commands of `plan.md` green, via `flock ~/.cache/binah-test-db.lock heavy …`
- [x] `cdt` at 390 and 1440 px: wrong password on `/en/login` and `/fr/login`, signed out (see Result)
- [ ] `cdt` signed in: `/en/seller/books/new` (a 501-character description) and a refused phone on `/en/checkout` — not done: no dev test password on file and none created or reset (review round 2, P2-2). What stands in: the API e2e `seller-listings.e2e-spec.ts` (the real refusal), `listing-form.test.tsx` fed that exact payload, and `checkout.test.tsx` / `seller-settings.test.tsx` rendered with only their segment's messages

## Human to-do

- [ ] (before: next-story) The `binah2_test` database holds a leftover shop `e2e-search-same-pending` (PENDING, no owner, created 2026-12-12 18:29 by another story's search e2e): `shops.e2e-spec.ts` « the seed shops are approved » fails on that database until it is removed. Not this story's data.

## Result

- API: `common/errors/error-codes.ts` (98 codes, mirrored in `@binah/shared` `API_ERROR_CODES`, kept equal and complete by `error-codes.spec.ts`); `VALIDATION_FAILED` details carry `limits` read from the class-validator metadata; delivery rules name their own rule (`districtsMissing`…); `ApiErrorDetailDto.message` documented as French for logs and API clients (OpenAPI regenerated).
- Emails: ICU catalogue `common/mail/messages/{fr,en}.json`, `composeMail(to, locale, request)` with `<html lang>`, `recipientLocale` (account, then `Accept-Language`, then fr), `webLink` (every link under `/fr` or `/en`); account emails and shop decisions use them; the dev sender prints the locale. `intl-messageformat` added to the API, `@formatjs/icu-messageformat-parser` for the parity spec.
- Web: `lib/api-errors.ts` (`readApiFailure`, `errorText`, `refusedFields`, `validationText`), `errors` and `validation` namespaces in `fr.json` / `en.json`; cart, add to cart, checkout, delivery settings, listing form and editor never show the API's `message`.
- `docs/conventions.md` « Messages to a user » (R6).
- Tests run: API unit (error codes, validation limits, templates, mail catalogue, shop decision mail, account emails), API e2e `shop-review` and `shops` (on `binah2_test`: green except the leftover-data test above), web `api-errors`, `listing-form`, `cart`, `cart-one-shop`, `checkout`, `seller-settings`, `client-messages`; typecheck of `apps/api` and `apps/web`; `oxlint` API and web; `pnpm run generate:api`. One full `pnpm test` (to name the hook's red tests): 2 API e2e expectations to update (the `en` decision test counted the confirmation email; `shops` tagline now carries `limits`), both fixed and rerun.
- Committed (4805fed); review round 1 fixes committed on top. The one full verify stays for closure (rule of 12/12).
- Browser (`cdt`, isolated context, servers by `binah-serve`, stopped after): `/en?modal=login` with a wrong password says « Wrong email or password. » at 390 and 1440 px, `<html lang="en">`; `/fr` says « Email ou mot de passe incorrect. » at both widths. The real API answered a 121-character shop tagline with `VALIDATION_FAILED` `[{ field: "tagline", rules: ["charLength"], limits: { min: 0, max: 120 } }]`. The copy's real refusal (`listingText` with `limits: { min: 1, max: 500 }`) is proven by the API e2e `seller-listings.e2e-spec.ts` and its English sentence by `listing-form.test.tsx` fed that exact payload; `/en/seller/books/new` and a refused phone on `/en/checkout` were not opened signed in: no test-seller or reader password is on file for this run, and no account was created (review round 1).

### Rollback Notes
