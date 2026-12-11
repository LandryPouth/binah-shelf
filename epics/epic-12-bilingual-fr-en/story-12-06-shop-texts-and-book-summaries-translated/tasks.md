# Tasks — Story 12-06

## Status: planned

## Pre-Implementation

- [ ] Story 12-04 landed on `develop`; otherwise stop (12-05 not required, but if landed its switch applies)

## Implementation

- [ ] Failing e2e: storefront, list `cacheOnly`, summary, English seller, switch off
- [ ] Migration `Store.textLang`, `Book.summaryLang`; seed; writes in `shops` and `catalog`
- [ ] `Localized` fields in the public DTOs; OpenAPI regenerated
- [ ] Storefront, list row and summary blocks with `TranslatedText`

## Validation

- [ ] Commands of `plan.md` green, via `flock ~/.cache/binah-test-db.lock heavy …`
- [ ] `cdt` at 390 px and 1440 px on `/en/stores/<slug>`, `/en/stores`, `/en/books/<slug>` with `TRANSLATION_PROVIDER=fake`

## Human to-do

## Result

### Rollback Notes
