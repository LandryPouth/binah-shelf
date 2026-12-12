# Tasks — Story 15-01

## Status: planned

## Pre-Implementation

- [ ] Epic 12 landed on `develop` (12-07's checks run on the new messages)
- [ ] Read `spec.md`, `plan.md`, the epic index (owner decisions 3 and 4), `docs/product/business-rules.md` P4–P5

## Implementation

- [ ] Migration `book_edition_cover` with rollback and its test
- [ ] Cover port, Open Library adapter, fake, budget (red tests first)
- [ ] `GET /v1/seller/editions/cover` and the relaxed publish rule (`PHOTO_REQUIRED` unless a kept `FOUND` cover)
- [ ] The card picture rule in one function, used by `bookCards` and the search CTEs
- [ ] Web: listing form, card, offer image order, book page header, attribution, Open Graph
- [ ] Admin « Retirer cette couverture » with audit
- [ ] `docs/product/business-rules.md` P4 and `docs/product/data-sources.md`

## Validation

- [ ] Commands of `plan.md` green, through `binah-heavy ai-flow verify --story`

## Human to-do

- [ ] (before: deploy) Set `OPEN_LIBRARY_CONTACT=landryp.dev@gmail.com` on the API host (the run sets it in `.env.example` and the local `.env`)
- [ ] (later) A lawyer's opinion on showing edition covers: later, not blocking while the sources are free and open (owner, 13/12)

## Result
