# Tasks — Story 15-07

## Status: in-progress

## Pre-Implementation

- [ ] Branch from `story-15-06-one-studio-with-autosaved-draft` with `story-15-05-titles-from-open-data` merged (or `develop` once 15-01, 15-05 and 15-06 landed)
- [ ] Read `spec.md`, `plan.md`, the epic index (owner decisions 1, 2, 3, 6, 10 and 11)

## Implementation

- [ ] Migration `isbn_facts` (enums, `BookEdition.factsSource`/`factsSourceId`, `IsbnFacts`, `IsbnFactsReport`) with rollback and its test
- [ ] Move 15-05's Open Library edition reader into `common/open-library/`; `OpenLibraryFacts` adapter (red tests first)
- [ ] `IsbnFactsService.lookup` (catalogue → stored → source), `GET /v1/seller/editions/by-isbn` (red tests first)
- [ ] The lock in `book-resolution.ts` and the lookup-before-transaction on publish, create and update (red tests first)
- [ ] Reports: model, route, limit, guard (red tests first)
- [ ] Admin: rows, correction and dismissal with journal (red tests first)
- [ ] Web studio step 1: ISBN first, `useIsbnLookup`, states, locks, change-ISBN overlay, draft `isbnLookup`
- [ ] Web report overlay; guichet row, chip, correction form
- [ ] Messages fr/en; `docs/product/business-rules.md`, `docs/product/data-sources.md`

## Validation

- [ ] Commands of `plan.md` green, through `heavy ai-flow verify --story`

## Acceptance Traceability

1. 
2. 
3. 
4. 
5. 
6. 
7. 
8. 
9. 
10. 
11. 
12. 
13. 
14. 
15. 
16. Browser check (cdt), recorded in `## Result`.

## Human to-do

- None required to ship (`OPEN_LIBRARY_CONTACT` is already a 15-01 deploy line).

## Result
