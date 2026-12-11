# Tasks — Story 12-05

## Status: planned

## Pre-Implementation

- [ ] Story 12-04 landed on `develop`, owner decision of 2026-12-11 recorded (switch off by default); otherwise stop
- [ ] ctx7: DeepL request size limit, quota error, `show_billed_characters`, tag handling with ignored tags

## Implementation

- [ ] Masking corpus first (red), then `protect` until green
- [ ] Single-flight, byte batches with per-batch persistence, circuit, budgets in the core
- [ ] Migration `TranslationUsage`, `TranslationSwitch`; usage ledger and switch service; writes spec
- [ ] `GET/PUT /v1/admin/translation` with audit; OpenAPI regenerated
- [ ] `/admin/translation` panel and nav entry; `adminTranslation` fr/en

## Validation

- [ ] Commands of `plan.md` green, via `flock ~/.cache/binah-test-db.lock heavy …`
- [ ] `cdt` at 390 px and 1440 px on `/admin/translation` with an admin test account

## Human to-do

- [ ] (before: deploy) Set a monthly character limit on the DeepL key in DeepL's console, equal to or below the app's monthly budget

## Result

### Rollback Notes
