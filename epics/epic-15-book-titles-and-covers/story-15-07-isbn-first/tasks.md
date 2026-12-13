# Tasks — Story 15-07

## Status: in-progress

## Pre-Implementation

- [x] Branch from `story-15-06-one-studio-with-autosaved-draft` with `story-15-05-titles-from-open-data` merged (or `develop` once 15-01, 15-05 and 15-06 landed)
- [x] Read `spec.md`, `plan.md`, the epic index (owner decisions 1, 2, 3, 6, 10 and 11)

## Implementation

- [x] Migration `isbn_facts` (enums, `BookEdition.factsSource`/`factsSourceId`, `IsbnFacts`, `IsbnFactsReport`) with rollback and its test
- [x] Move 15-05's Open Library edition reader into `common/open-library/`; `OpenLibraryFacts` adapter (red tests first)
- [x] `IsbnFactsService.lookup` (catalogue → stored → source), `GET /v1/seller/editions/by-isbn` (red tests first)
- [x] The lock in `book-resolution.ts` and the lookup-before-transaction on publish, create and update (red tests first)
- [x] Reports: model, route, limit, guard (red tests first)
- [x] Admin: rows, correction and dismissal with journal (red tests first)
- [x] Web studio step 1: ISBN first, `useIsbnLookup`, states, locks, change-ISBN overlay, draft `isbnLookup`
- [x] Web report overlay; guichet row, chip, correction form
- [x] Messages fr/en; `docs/product/business-rules.md`, `docs/product/data-sources.md`

## Validation

- [ ] Commands of `plan.md` green, through `heavy ai-flow verify --story`

## Acceptance Traceability

1. apps/web/__tests__/listing-studio.test.tsx::criterion 1: the ISBN is the book step's first field, with where to find it; « Pas d'ISBN ? » goes to the title
2. apps/api/test/isbn-facts.e2e-spec.ts::criterion 2: an ISBN of an edition Binah knows is CATALOGUE, its facts locked, Open Library never asked
3. apps/api/test/isbn-facts.e2e-spec.ts::criterion 3: an ISBN the source knows is FOUND with « A, B », kept with its key and date, never asked again
4. apps/api/test/isbn-facts.e2e-spec.ts::criterion 4: facts without a page count lock exactly the facts with a value
5. apps/api/test/isbn-facts.e2e-spec.ts::criterion 5: an ISBN nobody knows is NONE, kept, and asked again only after 30 days
6. apps/api/test/isbn-facts.e2e-spec.ts::criterion 6: the source down, slow or past its budget is UNKNOWN, nothing kept; not configured, nothing asked
7. apps/api/test/isbn-facts.e2e-spec.ts::criterion 7: with FOUND facts, another title or author is 409 ISBN_OTHER_BOOK, nothing written; the other facts are the source's — create, update and draft publish alike
8. apps/api/test/isbn-facts.e2e-spec.ts::criterion 8: an ISBN never looked up is looked up before the write; UNKNOWN leaves the body as typed
9. apps/api/test/isbn-facts.e2e-spec.ts::criterion 9: a copy from source facts makes an OPEN_LIBRARY edition with its key; a French title on /en is kept as given; a second shop joins it
10. apps/api/test/isbn-facts.e2e-spec.ts::criterion 10: without an ISBN, manual entry works as today and the edition is SELLER
11. apps/web/__tests__/listing-studio.test.tsx::criterion 11: changing a locked ISBN asks first; « Changer » clears what it filled, « Annuler » keeps all
12. apps/api/test/isbn-facts.e2e-spec.ts::criterion 12: « Signaler une erreur » is 201, 200 again from the same shop (one report), guarded, and 10 a day; the seller still publishes
13. apps/api/test/isbn-facts.e2e-spec.ts::criterion 13: « Corriger » with a reason changes the work for every edition (slug kept), journals once, closes the reports; next lookups say « D’après Binah »
14. apps/api/test/isbn-facts.e2e-spec.ts::criterion 14: roles, shops apart, invalid ISBN, and the 11th lookup in a minute is 429
15. apps/api/src/catalog/isbn-facts/open-library-facts.spec.ts::15. a redirect to another host, scheme or path is refused: nothing found, nothing else asked
16. Browser check (cdt), recorded in `## Result`.

## Human to-do

- None required to ship (`OPEN_LIBRARY_CONTACT` is already a 15-01 deploy line).

## Result
