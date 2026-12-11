# Tasks — Story 12-04

## Status: planned

## Pre-Implementation

- [ ] Story 12-01 landed on `develop`, `## Boundaries` approved with a name, owner decision 4 recorded; otherwise stop
- [ ] ctx7: `deepl-node` current major, NestJS `ConfigurableModuleBuilder`
- [ ] Scout: book page offer row, `catalog/book-page.ts`, `listings` writes, `common/phone-messages` adapter selection

## Implementation

- [ ] Failing tests: core (key, short-circuits, localize), contract suite on the fake, book page e2e, React toggle
- [ ] `packages/translation` core, `./server`, `./react`; dependency-cruiser rules
- [ ] Migration `TranslationMemory`, `Listing.descriptionLang`; `listings` writes the source language
- [ ] `apps/api/src/translation` host module, Prisma store, environment-chosen provider; `translation/public`
- [ ] `catalog` book page returns `Localized` descriptions; OpenAPI regenerated
- [ ] `copy-details.tsx` with `TranslatedText`; `translation` namespace fr/en

## Validation

- [ ] Commands of `plan.md` green, via `flock ~/.cache/binah-test-db.lock heavy …`
- [ ] `cdt` at 390 px and 1440 px on `/en/books/<slug>` with `TRANSLATION_PROVIDER=fake`

## Human to-do

- [ ] (before: deploy) Create a DeepL API key for Binah Shelf (Free, suffix `:fx`, for development and the pilot) and set `DEEPL_API_KEY` in `apps/api/.env` and on the API's host; until then content reads in its original (« Non configuré »)
- [ ] (before: later) Before any private content is translated: a DeepL API Pro key with a signed DPA, DeepL named as processor in the privacy policy, and « seule la version du libraire fait foi » in the terms

## Result

### Rollback Notes
