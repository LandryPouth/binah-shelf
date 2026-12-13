# Tasks — Story 15-05

## Status: planned

## Pre-Implementation

- [ ] 15-03 landed on `develop` (alias tables, `createAlias`, tombstone, search); 15-01 landed (Open Library budget and User-Agent)
- [ ] Read `spec.md`, `plan.md`, the epic index (owner decisions 1, 2, 6 and 9)

## Implementation

- [ ] Migration `book_edition_title_links` with rollback and its test
- [ ] Sure-link rule and adapters behind `TitleLinkSource`, with fakes (red tests first)
- [ ] The job under the 14-04 lock: queue, budget, retry dates, writes through `createAlias`
- [ ] Queue on create and edit in `listings`, no outbound call in the request
- [ ] `docs/product/data-sources.md` (Wikidata, Open Library edition data)

## Validation

- [ ] Commands of `plan.md` green, through `binah-heavy ai-flow verify --story`

## Human to-do

## Result
