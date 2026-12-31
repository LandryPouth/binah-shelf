# Tasks — Story 15-12

## Status: planned

After 15-13. In order; tests first, seen failing; then the named files only. Paths without a prefix are under `apps/api/`. **Checkpoint A** = tasks 1 to 6, **checkpoint B** = tasks 7 to 12; one commit at least each.

## Pre-Implementation

- [ ] Read `spec.md`, `plan.md`, the final `prisma/migrations/20261230120000_one_book_one_result/migration.sql` and `src/catalog/works.ts` (15-11's review fixes included)
- [ ] Read 15-13's final code against plan, « What 15-12 changes in 15-13 »; correct its `spec.md` sentence
- [ ] Write in `## Result` the p95 numbers of the starting commit, three runs, median per line: `CI=true binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/search.e2e-spec.ts -t "p95"`

## Implementation

### A. The database and the writes

- [ ] **1. The migrations**, in this order (`prisma/migrations/20261231170000_title_alias_source_owner/`, alone; `prisma/migrations/20261231180000_one_book_two_titles/migration.sql`; a file each in `prisma/rollbacks/`; `schema.prisma`: `OWNER` and the `workAuthor` index only)
  - Tests: `test/migrations/one-book-two-titles.e2e-spec.ts` (new): criterion 12: links from before the migration; up/down/up; function bodies back; a stock write, an edit and a publish under way; a rollback with an `OWNER` alias; every French or English edition with an ISBN queued
- [ ] **2. The pairs** (plan, « Which titles are paired »)
  - Tests: `test/works.e2e-spec.ts` with `pairsOf` recomputed in the test: criteria 4 and 5, the volumes, the order of the links (plan, « Situations » 7), a pair ended by a deletion, a language corrected, a title corrected; one link in each direction only
- [ ] **3. Writing and removing a link** (`src/catalog/title-aliases/title-aliases.ts`, `src/catalog/title-links/title-links.job.ts`)
  - Tests: `test/title-aliases.e2e-spec.ts`: criterion 6, the removed row on both books, one book deleted and made again, a German label removed, two shops on one alias and one on each side, then both gone, the reverse title typed after a removal, the suggestions; `test/title-links.e2e-spec.ts`: a link found joins; given again after a removal, it does not
- [ ] **4. Requests after a removal** (`src/listings/titles-separated-hooks.ts`, `src/listings/title-alias-removal.controller.ts`, `src/requests/answers-of-book.ts`, `requests.module.ts`, `reader-requests.service.ts`, `seller-requests.service.ts`)
  - Tests: `test/reader-requests.e2e-spec.ts`, `test/seller-requests.e2e-spec.ts`: criterion 7; hidden, past its 60 days, « moi aussi », a request without a book, the answers back after a new link
- [ ] **5. The owner's link, API** (`linkTitles`, `titleCandidates`; `src/listings/title-links.controller.ts`; `src/admin/journal-kinds.ts`, `packages/shared/src/audit.ts`)
  - Tests: `test/title-aliases.e2e-spec.ts`: criterion 15; each refusal, nothing written; the journal line. `test/title-links.e2e-spec.ts`: a source after the owner's link
- [ ] **6. Crossings and the writes' cost**
  - Tests: `test/works.e2e-spec.ts`: criterion 8; one deterministic test per new path (`setCopyOtherTitle`, the job, `removeAlias`, `linkTitles`): a second session holds the author's lock, the write waits on class 506 and holds no `Book` row; 15-11's and 15-13's rounds unchanged; criterion 13, the writes, numbers in `## Result`

### B. What readers see

- [ ] **7. The search** (`src/catalog/search.service.ts`, `search.dto.ts`)
  - Tests: `test/search.e2e-spec.ts`: criteria 1, 2, 9; the equivalence suite with pairs added
- [ ] **8. Speed** (plan, « Speed »): the fixture's 400 pairs and the line `pairedTitle`; three runs, medians in `## Result`. Do not go on while a line is over
- [ ] **9. The page** (`src/catalog/books.service.ts`, `book-page.dto.ts`, `in-stock-copies.ts`, `works.ts`)
  - Tests: `test/books.e2e-spec.ts`: criterion 3, a copy sold out in the title's language
- [ ] **10. Requests, the message and the exact copy** (`src/catalog/works.ts`, `isWork`; `src/catalog/book-offers-read.ts`; `src/requests/request-sweeps.service.ts`, `foundMessage`; no change in `src/cart/`, `src/orders/`)
  - Tests: `test/seller-requests.e2e-spec.ts`, `test/reader-requests.e2e-spec.ts`: criteria 7 (the late link), 11, 16, fr and en; `test/checkout.e2e-spec.ts`: criterion 10; `test/seller-listings.e2e-spec.ts`: criterion 11
- [ ] **11. Contract and web**: `pnpm run generate:api`, then `apps/web/`: `components/catalog/{languages-line,book-card,book-titles,join-titles}.tsx`, `lib/title-aliases.ts`, `components/search/use-live-search.ts`, `app/[locale]/(reader)/books/[slug]/{page,offer-row}.tsx`, `messages/{fr,en}.json`, `lib/client-messages.ts` if needed
  - Tests: `__tests__/search-listings.test.tsx`, `live-search.test.tsx`, `book-page.test.tsx`, `title-aliases.test.tsx`, `json-ld.test.tsx`, `seo-metadata.test.ts`; fr and en; the phone's bar (criteria 9, 10); the owner's list, empty, a book already joined, refused, without the second factor (criterion 15)
- [ ] **12. Rule P5** in `docs/product/business-rules.md`: « … toutes langues confondues, sous le titre de la langue du site quand le lien entre les titres est sûr (story 15-12) »

## Validation

- [ ] `heavy pnpm run typecheck`, `pnpm run lint`, `pnpm run lint:deps`
- [ ] Browser check with cdt, through `binah-heavy binah-serve`, at 390 and 1440 px, `/fr` and `/en` (criterion 14); servers stopped after
- [ ] `binah-heavy ai-flow verify --story`, once, at the end

## Human to-do

- `OPEN_LIBRARY_CONTACT` set on the API host, and in the local `.env` to see links arrive: without it 15-05's job does nothing, and only two shops or the owner can join two titles. No test needs it.

## Result
