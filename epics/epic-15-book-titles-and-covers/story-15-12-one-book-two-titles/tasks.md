# Tasks — Story 15-12

## Status: planned

After 15-13. In order; tests first, seen failing; then the named files only. Paths without a prefix are under `apps/api/`. **Checkpoint A** = tasks 1 to 4, **checkpoint B** = tasks 5 to 9; one commit at least each.

## Pre-Implementation

- [ ] Read `spec.md`, `plan.md`, the final `prisma/migrations/20261230120000_one_book_one_result/migration.sql` and `src/catalog/works.ts` (15-11's review fixes included)
- [ ] Write in `## Result` the p95 numbers of the starting commit, three runs, median per line: `CI=true binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/search.e2e-spec.ts -t "p95"`

## Implementation

### A. The database and the writes

- [ ] **1. The migration** (`prisma/migrations/20261231180000_one_book_two_titles/migration.sql`, `prisma/rollbacks/20261231180000_one_book_two_titles.down.sql`; `schema.prisma`: the `workAuthor` index only)
  - Tests: `test/migrations/one-book-two-titles.e2e-spec.ts` (new): criterion 12: links from before the migration; up/down/up; function bodies back; a stock write under way; the editions queued
- [ ] **2. The pairs** (plan, « Which titles are paired »)
  - Tests: `test/works.e2e-spec.ts` with `pairsOf` recomputed in the test: criteria 4 and 5, a pair ended by a deletion, a language corrected, a title corrected; one link in each direction only
- [ ] **3. Writing and removing a link** (`src/catalog/title-aliases/title-aliases.ts`, `src/catalog/title-links/title-links.job.ts`)
  - Tests: `test/title-aliases.e2e-spec.ts`: criterion 6, two shops on one alias and one on each side, then both gone, the reverse title typed after a removal, the suggestions; `test/title-links.e2e-spec.ts`: a link found joins; given again after a removal, it does not
- [ ] **4. Crossings**
  - Tests: `test/works.e2e-spec.ts`: criterion 8; one deterministic test per new path (`setCopyOtherTitle`, the job, `removeAlias`): a second session holds the author's lock, the write waits on class 506 and holds no `Book` row; 15-11's and 15-13's rounds unchanged

### B. What readers see

- [ ] **5. The search** (`src/catalog/search.service.ts`, `search.dto.ts`)
  - Tests: `test/search.e2e-spec.ts`: criteria 1, 2, 9; the equivalence suite with pairs added
- [ ] **6. Speed** (plan, « Speed »): the fixture's 400 pairs and the line `pairedTitle`; three runs, medians in `## Result`. Do not go on while a line is over
- [ ] **7. The page** (`src/catalog/books.service.ts`, `book-page.dto.ts`, `in-stock-copies.ts`, `works.ts`)
  - Tests: `test/books.e2e-spec.ts`: criterion 3, a copy sold out in the title's language
- [ ] **8. Requests and the exact copy** (`src/catalog/works.ts`, `isWork`; no change in `src/cart/`, `src/orders/`, `src/requests/`)
  - Tests: `test/seller-requests.e2e-spec.ts`, `test/reader-requests.e2e-spec.ts`: criteria 7, 11; `test/checkout.e2e-spec.ts`: criterion 10; `test/seller-listings.e2e-spec.ts`: criterion 11
- [ ] **9. Contract and web**: `pnpm run generate:api`, then `apps/web/`: `components/catalog/{languages-line,book-card,book-titles}.tsx`, `components/search/use-live-search.ts`, `app/[locale]/(reader)/books/[slug]/{page,offer-row}.tsx`, `messages/{fr,en}.json`, `lib/client-messages.ts` if needed
  - Tests: `__tests__/search-listings.test.tsx`, `live-search.test.tsx`, `book-page.test.tsx`, `title-aliases.test.tsx`, `json-ld.test.tsx`, `seo-metadata.test.ts`; fr and en
- [ ] **10. Rule P5** in `docs/product/business-rules.md`: « … toutes langues confondues, sous le titre de la langue du site quand le lien entre les titres est sûr (story 15-12) »

## Validation

- [ ] `heavy pnpm run typecheck`, `pnpm run lint`, `pnpm run lint:deps`
- [ ] Browser check with cdt, through `binah-heavy binah-serve`, at 390 and 1440 px, `/fr` and `/en` (criterion 14); servers stopped after
- [ ] `binah-heavy ai-flow verify --story`, once, at the end

## Human to-do

- `OPEN_LIBRARY_CONTACT` set on the API host, and in the local `.env` to see links arrive: without it 15-05's job does nothing, and only two shops can join two titles. No test needs it.

## Result
