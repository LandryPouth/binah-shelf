# Tasks — Story 15-13

## Status: planned

After 15-11 is merged. In order; tests first, seen failing; then the named files only. Paths without a prefix are under `apps/api/`.

## Pre-Implementation

- [ ] Read `spec.md`, `plan.md`, 15-11's « Locks », `src/catalog/book-resolution.ts` in full

## Implementation

- [ ] **1. Looking the book up and the table** (`src/catalog/book-resolution.ts`: `printingOf`, `bySuggestion`)
  - Tests: `test/seller-listings.e2e-spec.ts`: each line of the table, criteria 1 and 2, a suggestion tapped then changed of language, an ISBN of another language; split « fills blanks only… » as the plan says
- [ ] **2. The language corrected** (`printingOf` with `leaving`, `setOwnWork`'s comment)
  - Tests: `test/my-books.e2e-spec.ts`: criteria 3 and 5; the two tests named in the plan; a held copy (409); title and language together; no language to French
- [ ] **3. The emptied printing** (`removeIfOrphan`)
  - Tests: `test/my-books.e2e-spec.ts`: criterion 4 by an edit and by a deletion; a request linked to the emptied printing keeps its link; the catalogue's printing stays; the deletion tests of today unchanged
- [ ] **4. Crossings**
  - Tests: `test/works.e2e-spec.ts`: criterion 6, then 15-11's rounds with a language correction added
- [ ] **5. « Fiche à corriger »** (`src/catalog/isbn-facts/isbn-facts.service.ts`, `correct`)
  - Tests: `test/isbn-facts.e2e-spec.ts`: criterion 7, a twin with no language
- [ ] **6. The choice on the page** (`apps/web/lib/books.ts`, `lib/search.ts`, `lib/seo.ts`, `app/[locale]/(reader)/books/[slug]/language-choice.tsx`, `page.tsx`, `messages/{fr,en}.json`)
  - Tests: `__tests__/book-page.test.tsx`, `books-client.test.ts`, `search-listings.test.tsx`, `json-ld.test.tsx`
  - Cases: `?language=` unknown, repeated, or empty here; `unknown`; with `?listing=` of the other language; « 1 exemplaire »; the phone's bar with one copy left after the choice; the canonical address without `?language=`
- [ ] **7. Contract**: `pnpm run generate:api` gives no diff

## Validation

- [ ] `heavy pnpm run typecheck`, `pnpm run lint`, `pnpm run lint:deps`
- [ ] The p95 test of `test/search.e2e-spec.ts` still under 100 ms (`CI=true`, `-t "p95"`)
- [ ] Browser check with cdt, through `binah-heavy binah-serve`, 390 and 1440 px, `/fr` and `/en` (criterion 9); servers stopped after
- [ ] `binah-heavy ai-flow verify --story`, once, at the end

## Human to-do

- None.

## Result
