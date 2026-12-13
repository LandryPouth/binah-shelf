# Tasks — Story 15-05

## Status: in-progress

## Pre-Implementation

- [x] 15-03 and 15-01 in this branch (not yet on `develop`: branch made from `story-15-03` (PR #114), `story-15-01` (PR #111) merged in at 93960db): alias tables, `createAlias`, tombstone, search; Open Library budget and User-Agent
- [x] Read `spec.md`, `plan.md`, the epic index (owner decisions 1, 2, 6 and 9)

## Implementation

- [x] Migration `book_edition_title_links` with rollback and its test
- [x] Sure-link rule and adapters behind `TitleLinkSource`, with fakes (red tests first)
- [x] The job under the 14-04 lock: queue, budget, retry dates, writes through `createAlias`
- [x] Queue on create and edit in `listings`, no outbound call in the request
- [x] `docs/product/data-sources.md` (Wikidata, Open Library edition data)

## Validation

- [ ] Commands of `plan.md` green, through `binah-heavy ai-flow verify --story`

## Human to-do

- [ ] (before: deploy) set `OPEN_LIBRARY_CONTACT` on the API host (a real contact address, never committed): without it the job does nothing.

## Result
