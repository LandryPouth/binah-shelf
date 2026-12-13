# Plan — Story 15-05

## Implementation Context

- Execution mode: `STANDARD` (outbound lookup to two fixed hosts, writes that readers' search reads, a migration). TDD for the sure-link rule, the budget and the retry dates, the tombstone and the guard.
- Targets:
  - **Migration `book_edition_title_links`:** `BookEdition.titleLinksStatus` (enum) and `titleLinksCheckedAt`, a partial index on editions to look up; rollback file and its test.
  - **API, `catalog/title-links/`:**
    - port `TitleLinkSource` (`linksFor(isbn13): Promise<SureLink[] | 'UNKNOWN'>`), adapters `OpenLibraryTitleLinks` and `WikidataTitleLinks`, a fake for tests;
    - the job under the 14-04 lock, reading the queue by `titleLinksStatus` and dates;
    - writes through 15-03's exported `createAlias(tx, …)`; never into the alias tables directly.
  - **API, `listings`:** queue the edition when a create or an edit gives it a valid ISBN-13 (sets the status to null in the same transaction), no outbound call.
  - **Shared:** the Open Library budget and User-Agent from 15-01's `catalog/covers/` (one budget for the process).
  - **Docs:** `docs/product/data-sources.md`.

## Decisions

- **A job, not the request.** The seller's form never waits on Open Library or Wikidata; it shows what the job already found, through 15-03's suggestions.
- **Sure means two precise editions.** A missed link costs nothing; a wrong one shows a wrong title to every reader. So a label alone writes nothing.
- **No new alias table or source value.** 15-03 already has `OPEN_LIBRARY`, `WIKIDATA` and their weight.
- **The admin only removes**, from the book page (15-03). The tombstone binds this job too.

## Test Plan

- Unit tests: the sure-link rule on fake Open Library and Wikidata answers (each refused shape of criterion 3); the retry dates; the 50-editions cap.
- API e2e: the job end to end with the fake adapters (criteria 1, 2, 5, 6, 8), the contact unset and the budget (4), no outbound call in the seller's request (7), search finding the book by the alias.
- Migration test: up, rollback, up.
- No browser check of its own: what readers see is 15-03's line, already checked there; one cdt pass on `/fr` searching an alias written by the job in dev is enough (390 and 1440 px).

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | Open Library sure link published | |
| 2 | Wikidata sure link published | |
| 3 | unsure answers write nothing | |
| 4 | contact unset, budget, retry dates | |
| 5 | tombstone respected | |
| 6 | catalogue match after the job | |
| 7 | no outbound call in the request | |
| 8 | 14-02 guard on found titles | |
