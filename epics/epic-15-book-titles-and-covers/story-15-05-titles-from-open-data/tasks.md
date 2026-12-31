# Tasks — Story 15-05

## Status: done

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

- [x] (later) open this story's PR once 15-01 (#111) and 15-03 (#114) have landed and `develop` is merged into this branch: the branch carries both, unmerged (the run does it, not the owner). — obsolete (30/12/2026) : PR #125 fusionnée dans `develop` (9b82daa4).

## Result

- Start SHA 93960db (merge of `story-15-01-real-covers-by-isbn` into this branch, made from `story-15-03`). Merge resolutions: both sides kept (schema, listings module, search card `photoIsCover` + `matchedAlias`, `saveListing`/`createListing` take both `useEditionCover` and `otherTitle`); OpenAPI client regenerated.
- 15-01's Open Library budget and identity moved to `apps/api/src/common/open-library/` (one budget object for the process, covers and titles).
- Migration `20261214140000_book_edition_title_links` (+ rollback, up/rollback/up test); `catalog/title-links/`: pure sure-link rule (`sure-links.ts`), adapters `OpenLibraryTitleLinks` and `WikidataTitleLinks` behind `TitleLinkSource`, `TitleLinksJob` (`*/2 * * * *`, cron lock 7, 2 editions per run since review round 1), `queueTitleLinks` at the end of `resolveBook`.
- Tests: `sure-links.spec.ts` (13), `title-link-adapters.spec.ts` (10), `test/title-links.e2e-spec.ts` (9, criteria 1–8 and the variant edge case), migration test; two later tests updated for the merge (`search.e2e-spec.ts` card gains `matchedAlias`, `no-reference-moderation` sees the new columns and index).
- `heavy ai-flow verify --story` green (coverage: test-file evidence, no lcov); first run red on those two later tests, fixed in f705798.
- Browser check not run: what readers see is 15-03's line (« Paru en anglais sous le titre… »), proven here at the API (search `matchedAlias`, book page `otherTitles`); a job-written alias in dev would need a real network call.
- Risks: Wikidata's 28 hyphenations per query is unproven against the live service (fixtures only); Open Library's `editions.json` order decides which 50 editions are read for a large work.
- Review round 1 (PASS, 0 P1; 4 P2 and 10 P3, all closed, see plan.md): the job takes half the Open Library budget at most and 2 editions a run; a fair queue (one slot for the oldest dated edition, the rest turn by turn across the proposing shops); links only when the looked-up edition is this book (`isThisBook`, Wikidata's P1476 read); `translationOfWork` deferred and dated in the epic index; faults `UNKNOWN` and reported, one bad edition set aside; backoff with the new `titleLinksAttempts` column (this story's migration; on `binah10_test` added by hand and the checksum updated); one work only; 2 titles a language; answers read up to 2 MiB in bytes, non-JSON `UNKNOWN`; redirects without `.json` and one merged record followed; lock key 7.
- Regression tests: 6 new e2e (`review round 1` block of `test/title-links.e2e-spec.ts`), all red on the code before the fixes and green after; unit tests added in `sure-links.spec.ts`, `title-link-adapters.spec.ts`, `open-library-budget.spec.ts`; the migration test checks the attempts CHECK. Fixtures changed with the rule: the fake edition found by ISBN now carries the book's title (as a right ISBN does).
- Closing verify after round 1: first run red on `no-reference-moderation` (its column list lacked `titleLinksAttempts`), fixed in 2d3fa7e; second run green (`2026-12-13T17-50-55-068Z-verify.json`). Its warnings come from the 15-01 merge in this branch (web tests, policy files), not from 15-05.
