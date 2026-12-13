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

- [x] Commands of `plan.md` green, through `binah-heavy ai-flow verify --story`

## Human to-do

- [ ] (before: deploy) set `OPEN_LIBRARY_CONTACT` on the API host (a real contact address, never committed): without it the job does nothing.

## Result

- Start SHA 93960db (merge of `story-15-01-real-covers-by-isbn` into this branch, made from `story-15-03`). Merge resolutions: both sides kept (schema, listings module, search card `photoIsCover` + `matchedAlias`, `saveListing`/`createListing` take both `useEditionCover` and `otherTitle`); OpenAPI client regenerated.
- 15-01's Open Library budget and identity moved to `apps/api/src/common/open-library/` (one budget object for the process, covers and titles).
- Migration `20261213140000_book_edition_title_links` (+ rollback, up/rollback/up test); `catalog/title-links/`: pure sure-link rule (`sure-links.ts`), adapters `OpenLibraryTitleLinks` and `WikidataTitleLinks` behind `TitleLinkSource`, `TitleLinksJob` (`*/2 * * * *`, cron lock 6, 5 editions per run), `queueTitleLinks` at the end of `resolveBook`.
- Tests: `sure-links.spec.ts` (13), `title-link-adapters.spec.ts` (10), `test/title-links.e2e-spec.ts` (9, criteria 1–8 and the variant edge case), migration test; two later tests updated for the merge (`search.e2e-spec.ts` card gains `matchedAlias`, `no-reference-moderation` sees the new columns and index).
- `heavy ai-flow verify --story` green (coverage: test-file evidence, no lcov); first run red on those two later tests, fixed in f705798.
- Browser check not run: what readers see is 15-03's line (« Paru en anglais sous le titre… »), proven here at the API (search `matchedAlias`, book page `otherTitles`); a job-written alias in dev would need a real network call.
- Risks: Wikidata's 28 hyphenations per query is unproven against the live service (fixtures only); Open Library's `editions.json` order decides which 50 editions are read for a large work.

