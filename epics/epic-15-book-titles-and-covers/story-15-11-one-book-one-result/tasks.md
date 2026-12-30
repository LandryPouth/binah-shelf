# Tasks — Story 15-11

## Status: planned

Do them in order. In each, write the tests first and see them fail. After each, run the named files only.

## Pre-Implementation

- [ ] Read `spec.md`, `plan.md`, 15-03's first decisions, migration `20261207130000_book_stock_summary` in full
- [ ] Note the p95 numbers of `develop`: `CI=true binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/search.e2e-spec.ts -t "p95"`

## Implementation

- [ ] **1. The group in the database** (plan, migration steps 1 to 4)
  - Tests: `apps/api/test/works.e2e-spec.ts`, `apps/api/test/migrations/one-book-one-result.e2e-spec.ts`
  - Files: `prisma/migrations/20261230120000_one_book_one_result/migration.sql`, `prisma/rollbacks/20261230120000_one_book_one_result.down.sql`, `prisma/schema.prisma`
  - Cases: accents and spaces; « Newport, Cal »; an initial more; « Collectif », « Various Authors »; same title, other author; unknown language; three printings; title corrected in and out; oldest deleted; rayon null then filled; `createMany` of both printings in one statement; two transactions at once
- [ ] **2. The summaries per work** (steps 5 to 8)
  - Tests: `works.e2e-spec.ts`, `test/book-stock-summary.e2e-spec.ts` (still green, with its deadlock cases), `src/catalog/summary-writes.spec.ts`
  - Files: the same migration, `test/fixtures/stock-summary.ts` (the recomputation per work and scope)
  - Cases: one shop with both languages and two conditions; unknown language only in `'*'`; last French copy sold (its row goes, `'*'` stays); shop suspended, then approved; regroup while a copy is reserved; opposite carts over the two printings of one work
- [ ] **3. The search** (`search.service.ts`, `book-stock-summary.ts`, `in-stock-copies.ts`, new `works.ts`, `search.dto.ts`)
  - Tests: `test/search.e2e-spec.ts`: criteria 1, 2, 4, 5, 6; extend the equivalence fixture before touching `summaryPath`
  - Cases: a match by one printing's publisher, ISBN or other title; `lang` fr, en, absent; language filter with city, condition, price, shop; cursor in the four sorts; a shop's list still one item per copy
  - Then the p95 test, with one book in ten in two languages: every line under 100 ms. Write the numbers in `## Result`
- [ ] **4. The live search** (`suggest` in `search.service.ts`): total, author rows, `languages`
- [ ] **5. The book page API** (`books.service.ts`, `book-page.ts`, `book-page.dto.ts`, `bookOffers`, `title-aliases.ts` `bookTitles`)
  - Tests: `test/books.e2e-spec.ts`, `src/catalog/book-page.spec.ts`
  - Cases: either address, either locale; nothing in stock; an unknown language; the summary of the other printing; two editions alike in two languages; an other title on both printings; the rail without the other printing
- [ ] **6. The copy joins its language** (`book-resolution.ts`, `isbn-facts.service.ts`)
  - Tests: `test/seller-listings.e2e-spec.ts` (each line of the spec's table), `test/my-books.e2e-spec.ts` (an edit without ISBN stays), `test/isbn-facts.e2e-spec.ts`
  - Cases: suggestion tapped then changed language; ISBN known in another language than typed (the ISBN wins); two shops creating the same French printing at once
- [ ] **7. Requests** (`requests/seller-requests.service.ts`, `catalog/public/index.ts`)
  - Tests: `test/seller-requests.e2e-spec.ts`, `test/reader-requests.e2e-spec.ts`: criterion 12, both ways
- [ ] **8. The exact copy**: a test in `test/checkout.e2e-spec.ts` (criterion 8), no change in `cart/` or `orders/`
- [ ] **9. Contract**: `pnpm run generate:api`, commit the generated files
- [ ] **10. Web, cards and live search** (`languages-line.tsx`, `book-card.tsx`, `use-live-search.ts`, `lib/search.ts`, `search-listings.tsx`)
  - Tests: `__tests__/search-listings.test.tsx`, `live-search.test.tsx`, fr and en; one language: no line
- [ ] **11. Web, book page** (`page.tsx`, `language-choice.tsx`, `offer-row.tsx`, `lib/books.ts`, `lib/seo.ts`)
  - Tests: `__tests__/book-page.test.tsx`, `books-client.test.ts`, `seo-metadata.test.ts`, `json-ld.test.tsx`
  - Cases: `?language=` unknown, repeated, or empty here; with `?listing=` of the other language; « Dernier exemplaire » per language; the phone's bar with one copy left after the choice
- [ ] **12. Messages** fr/en (`messages/{fr,en}.json`, `lib/client-messages.ts`)
- [ ] **13. Rule P5** in `docs/product/business-rules.md`: « une carte de livre = un livre, toutes langues confondues (story 15-11) »

## Validation

- [ ] `heavy pnpm run typecheck`, `pnpm run lint`, `pnpm run lint:deps`
- [ ] Browser check with cdt, through `binah-heavy binah-serve`, at 390 and 1440 px, `/fr` and `/en` (criterion 10); servers stopped after
- [ ] `binah-heavy ai-flow verify --story`, once, at the end

## Human to-do

- None. The migration is applied by the usual `prisma migrate deploy`.

## Result
