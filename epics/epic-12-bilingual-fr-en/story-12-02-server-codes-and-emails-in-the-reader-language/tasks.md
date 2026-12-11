# Tasks — Story 12-02

## Status: planned

## Pre-Implementation

- [ ] Story 12-01 landed on `develop`; otherwise stop
- [ ] List every `new ApiError(` code and every web site that reads `error.code` or `error.message`

## Implementation

- [ ] Failing tests: `errorText`, mail parity, recipient locale, `en` shop decision email
- [ ] `error-codes.ts`; validation `limits`
- [ ] `errors` / `validation` namespaces in `fr.json` and `en.json`; `lib/api-errors.ts`; every call site moved to it
- [ ] Mail catalogue fr/en, `composeMail` with locale, links under the locale; account emails and shop decision
- [ ] `docs/conventions.md` « Messages to a user »

## Validation

- [ ] Commands of `plan.md` green, via `flock ~/.cache/binah-test-db.lock heavy …`
- [ ] `cdt` at 390 px: wrong password on `/en/login`, an over-long description on `/en/seller/books/new`

## Human to-do

## Result

### Rollback Notes
