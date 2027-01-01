# Tasks — Story 15-14

## Status: planned

After 15-12; it does not wait for 15-16. In order; tests first, seen failing; then the named files only. Paths without a prefix are under `apps/api/`. One commit at least per task.

## Pre-Implementation

- [ ] Read `spec.md`, `plan.md`, then check every line of « What it relies on » on the final code; write in `## Result` what differs
- [ ] Look again for a list of books added since 31/12: `grep -rnE "bookCards|editionCovers|inStockCopyRows|inStockCopyDetails|bookCardsOf" src`; a new one goes in the plan's table

## Implementation

- [ ] **1. The measure** (plan, « Speed »): the six new lines in the p95 test; three runs on the starting code, medians in `## Result`, **before any other change**; the sitemap page's start confirms or corrects its 300 ms bound, with the reason
- [ ] **2. The card and its cover** (`src/catalog/in-stock-copies.ts`, `book-cards.ts`, `search.service.ts`, `books.service.ts` `picture`)
  - Tests: `test/search.e2e-spec.ts`: criteria 7, 10 (search and page); `test/books.e2e-spec.ts`: criterion 7
  - Run the p95 test: do not go on while a search line is over
- [ ] **3. The home, the idle shelves, the rail** (`src/catalog/home.service.ts`, `home.controller.ts`, `discover.service.ts`, `discover-rank.ts`, `discover.controller.ts`, `books.service.ts`)
  - Tests: `test/home.e2e-spec.ts`: criteria 1, 2 (« Houseboy » on the top shelf on `/en`), 7, 8, 11, 12; `test/discover.e2e-spec.ts`: criteria 3, 7, 11; `test/books.e2e-spec.ts`: criteria 4 (with a rail kept from before a join), 11
- [ ] **4. « Pour vous »** (`src/catalog/reader-home-read.ts`, `src/catalog/public/index.ts`, `src/home/connected-home.service.ts`, `connected-home.controller.ts`, `picks.rules.ts`)
  - Tests: `src/home/picks.rules.spec.ts`, `test/connected-home.e2e-spec.ts`: criteria 5 (a held pick whose English copy sells out stays), 6, 7, 11, 12
- [ ] **5. « Demandes »** (`src/listings/shelf-history.ts`, `src/listings/public/index.ts`, `src/requests/seller-requests.service.ts`)
  - Tests: `test/seller-requests.e2e-spec.ts`: criterion 13
- [ ] **6. The sitemap** (`src/catalog/sitemap-books.service.ts`, `src/common/sitemap/sitemap.dto.ts`)
  - Tests: `test/sitemap.e2e-spec.ts`: criterion 9
- [ ] **7. Every card against the search and the page**: `test/search.e2e-spec.ts`, criterion 10 for all the lists
- [ ] **8. Contract and web**: `pnpm run generate:api`, then `apps/web/`: `lib/{home,discover,connected-home,sitemap}.ts` (home and discover: the 60 s `revalidate` stays, one address per language), `components/home/public-home.tsx`, `components/connected-home/connected-home.tsx`, `app/[locale]/(reader)/page.tsx`, `app/[locale]/(reader)/search/page.tsx`
  - Tests: `__tests__/home-client.test.ts`, `home.test.tsx`, `search-shelves.test.tsx`, `connected-home.test.tsx`, `sitemap.test.ts`: criteria 1, 8, 9, 11, fr and en; an answer without the new fields
- [ ] **9. Speed**: three runs on the branch, medians beside those of task 1 (criterion 14)

## Validation

- [ ] `heavy pnpm run typecheck`, `pnpm run lint`, `pnpm run lint:deps`
- [ ] Browser check with cdt, through `binah-heavy binah-serve`, at 390 and 1440 px, `/fr` and `/en` (criterion 15); servers stopped after
- [ ] `binah-heavy ai-flow verify --story`, once, at the end

## Human to-do

None blocks. After the deploy, if a search console is used: send `/sitemap.xml` again, so the old addresses leave sooner.

## Result
