# Tasks — Story 15-06

## Status: planned

## Pre-Implementation

- [ ] 15-01, 15-02, 15-03 and 15-05 landed on `develop` (cover box, 1 to 6 pictures, main photo, the other-title field moves into the studio)
- [ ] Read `spec.md`, `plan.md`, the epic index (owner decisions 7 and 10)

## Implementation

- [ ] Migration `listing_draft` with rollback and its test
- [ ] `missingFor` and the draft service: create, open for a copy, save with revision, discard (red tests first)
- [ ] Publish in one transaction through the create and update paths, reservation rule (red tests first)
- [ ] Limits, error codes, photo cleanup keeping draft uploads
- [ ] Web studio: steps, step bar and list, live preview, `useDraftAutosave`, indicator, missing list
- [ ] Entry points and redirects; remove `ListingForm` and `ListingEditor`
- [ ] « Mes livres »: « À compléter », « Modifications non publiées », filter
- [ ] Messages fr/en, `docs/product/business-rules.md`

## Validation

- [ ] Commands of `plan.md` green, through `binah-heavy ai-flow verify --story`

## Human to-do

## Result
