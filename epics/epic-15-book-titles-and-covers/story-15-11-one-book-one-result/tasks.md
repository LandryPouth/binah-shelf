# Tasks — Story 15-11

## Status: planned

Do them in order. In each, write the tests first and see them fail. After each, run the named files only. Paths without a prefix are under `apps/api/`.

## Pre-Implementation

- [ ] Read `spec.md`, `plan.md` (« Locks » twice), 15-03's first decisions, migration `20261207130000_book_stock_summary` in full
- [ ] Write in `## Result` the p95 numbers of `develop`: `CI=true binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/search.e2e-spec.ts -t "p95"`

## Implementation

### Checkpoint A: the database and the locks

- [ ] **1. The group** (plan, migration 1, 2, 4, 6, 7)
  - Tests: `test/works.e2e-spec.ts` (new), `test/migrations/one-book-one-result.e2e-spec.ts` (new, modelled on `test/migrations/book-stock-summary.e2e-spec.ts`)
  - Files: `prisma/migrations/20261230120000_one_book_one_result/migration.sql`, `prisma/rollbacks/20261230120000_one_book_one_result.down.sql`, `prisma/schema.prisma`
  - Cases for the key: accents and spaces; « Newport, Cal »; « Thaler et Sunstein », « Thaler & Sunstein »; an initial more; every author of the spec's « names nobody » list, in capitals and with a typographic apostrophe; an empty title; a Cyrillic author; same title, other author
  - Cases for the group: unknown language; three printings; a title corrected in, then out; a title corrected to an author that names nobody; the oldest deleted; rayon null then filled; `createMany` of both printings in one statement; an older `createdAt` inserted later
- [ ] **2. The summaries per work** (migration 3, 5, 7, 8)
  - Tests: `test/works.e2e-spec.ts`; `test/book-stock-summary.e2e-spec.ts` (green, unchanged); `src/catalog/summary-writes.spec.ts`
  - Files: the same migration, `test/fixtures/stock-summary.ts` (the recomputation per work and scope)
  - Cases: one shop with both languages and two conditions; unknown language only in `'*'`; last French copy sold (its row goes, `'*'` stays); shop suspended, then approved; language corrected on a printing in stock; head of the work deleted
- [ ] **3. The locks and the retries** (plan, « Locks »)
  - Tests: `test/works.e2e-spec.ts` (criteria 11 and 13); `test/isbn-facts.e2e-spec.ts` and `test/my-books.e2e-spec.ts` get one crossing case each, their existing cases unchanged
  - Files: `src/catalog/works.ts` (new, `lockWorks`), `src/catalog/book-resolution.ts` (`resolveBook`), `src/catalog/isbn-facts/isbn-facts.service.ts` (`correct`), `src/listings/my-listings.service.ts` (`remove`), `src/catalog/public/index.ts`
  - Cases: opposite carts over the two printings of one work; a hold on the last copy during a regroup; the five calls of criterion 13, twenty rounds; the forced deadlock on « Corriger » and on « Supprimer »
  - **Commit. Checkpoint A can be reviewed.** `pnpm --filter @binah/api exec vitest run src/catalog` and `heavy pnpm run typecheck` green

### Checkpoint B: what readers see

- [ ] **4. The search, from the copies** (`src/catalog/search.service.ts`, `in-stock-copies.ts`, `works.ts`, `search.dto.ts`)
  - Tests: `test/search.e2e-spec.ts`, criteria 1, 2, 4, 5, 6, with `useStockSummary = false`
  - Cases: a match by one printing's publisher, ISBN or other title; `lang` fr, en, absent; language filter with city, condition, price, shop; cursor in the four sorts; a shop's list still one item per copy
- [ ] **5. The search, from the summary** (`summaryPath`, `book-stock-summary.ts`)
  - Tests: extend the equivalence suite of `test/search.e2e-spec.ts` first (every third book with a second printing), see it fail, then write
- [ ] **6. Speed** (plan, « Speed, measured »): the p95 fixture and its three new lines, every line under 100 ms; numbers of `develop` and of the branch in `## Result`. Do not go on while a line is over
- [ ] **7. The live search** (`suggest` in `search.service.ts`): total, author rows by compared author, `languages`. Run the p95 test again: `suggestTwoLetters` and `suggestSixWords` are its lines
- [ ] **8. The book page API and the other titles** (`books.service.ts`, `book-page.ts`, `book-page.dto.ts`, `bookOffers`, `title-aliases/title-aliases.ts`)
  - Tests: `test/books.e2e-spec.ts`, `src/catalog/book-page.spec.ts`, `test/title-aliases.e2e-spec.ts` (criterion 15)
  - Cases: either address, either locale; nothing in stock; an unknown language; the summary of the other printing; two editions alike in two languages; the rail without the other printing; a removed title typed again on the other printing
- [ ] **9. Requests** (`src/requests/seller-requests.service.ts` line 233 and `describeForDraft`, `src/catalog/public/index.ts`)
  - Tests: `test/seller-requests.e2e-spec.ts`, `test/reader-requests.e2e-spec.ts`: criterion 12, both ways; « Newport, Cal » in the draft; a « Collectif » book still compared exactly
- [ ] **10. The exact copy and the contract**: a test in `test/checkout.e2e-spec.ts` (criterion 8), no change in `src/cart/` or `src/orders/`; then `pnpm run generate:api`, generated files committed
- [ ] **11. Web** (`apps/web/`)
  - Files: `components/catalog/languages-line.tsx` (new), `components/catalog/book-card.tsx`, `components/search/use-live-search.ts`, `app/[locale]/(reader)/books/[slug]/page.tsx` and `offer-row.tsx`, `lib/seo.ts`, `messages/{fr,en}.json`, `lib/client-messages.ts`
  - Tests: `__tests__/search-listings.test.tsx`, `live-search.test.tsx`, `book-page.test.tsx`, `seo-metadata.test.ts`, `json-ld.test.tsx`
  - Cases: fr and en; one language: no line, no language on the rows, the tag as today; « Dernier exemplaire » per language; the two canonicals
- [ ] **12. Rule P5** in `docs/product/business-rules.md`: « une carte de livre = un livre, toutes langues confondues (story 15-11) »

## Validation

- [ ] `heavy pnpm run typecheck`, `pnpm run lint`, `pnpm run lint:deps`
- [ ] Browser check with cdt, through `binah-heavy binah-serve`, at 390 and 1440 px, `/fr` and `/en` (criterion 10); servers stopped after
- [ ] `binah-heavy ai-flow verify --story`, once, at the end

## Human to-do

- None. The migration is applied by the usual `prisma migrate deploy`.

## Result
