# Tasks — Story 15-12

## Status: in-progress

After 15-13. In order; tests first, seen failing; then the named files only. Paths without a prefix are under `apps/api/`. **Checkpoint A** = tasks 1 to 5, **checkpoint B** = tasks 6 to 11; one commit at least each.

## Pre-Implementation

- [x] Read `spec.md`, `plan.md`, the final `prisma/migrations/20261230120000_one_book_one_result/migration.sql` and `src/catalog/works.ts` (15-11's review fixes included)
- [x] Read 15-13's final code against plan, « What 15-12 changes in 15-13 »; correct its `spec.md` sentence
- [ ] Write in `## Result` the p95 numbers of the starting commit, three runs, median per line: `CI=true binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/search.e2e-spec.ts -t "p95"`

## Implementation

### A. The database and the writes

- [x] **1. The migrations**, in this order (`prisma/migrations/20261231170000_title_alias_source_owner/`, alone; `prisma/migrations/20261231180000_one_book_two_titles/migration.sql`; a file each in `prisma/rollbacks/`; `schema.prisma`: `OWNER` and the `workAuthor` index only)
  - Tests: `test/migrations/one-book-two-titles.e2e-spec.ts` (new): criterion 12: links from before the migration; up/down/up; function bodies back; a stock write, an edit and a publish under way; a rollback with an `OWNER` alias written by hand; every French or English edition with an ISBN queued
- [x] **2. The pairs** (plan, « Which titles are paired »)
  - Tests: `test/works.e2e-spec.ts` with `pairsOf` recomputed in the test: criteria 4 and 5, the volumes, the order of the links (plan, « Situations » 7), an `OWNER` row written by hand taking the place of a source's (15-16 relies on it), a pair ended by a deletion, a language corrected, a title corrected; one link in each direction only
- [x] **3. Writing and removing a link** (`src/catalog/title-aliases/title-aliases.ts`, `src/catalog/title-links/title-links.job.ts`)
  - Tests: `test/title-aliases.e2e-spec.ts`: criterion 6, the removed row on both books, one book deleted and made again, a German label removed, two shops on one alias and one on each side, then both gone, the reverse title typed after a removal, the suggestions; `test/title-links.e2e-spec.ts`: a link found joins; given again after a removal, it does not
- [x] **4. Requests after a removal** (`src/listings/titles-separated-hooks.ts`, `src/listings/title-alias-removal.controller.ts`, `src/requests/answers-of-book.ts`, `requests.module.ts`, `reader-requests.service.ts`, `seller-requests.service.ts`)
  - Tests: `test/reader-requests.e2e-spec.ts`, `test/seller-requests.e2e-spec.ts`: criterion 7; hidden, past its 60 days, « moi aussi », a request without a book
- [x] **5. Crossings and the writes' cost**
  - Tests: `test/works.e2e-spec.ts`: criterion 8; one deterministic test per new path (`setCopyOtherTitle`, the job, `removeAlias`): a second session holds the author's lock, the write waits on class 506 and holds no `Book` row; 15-11's and 15-13's rounds unchanged; criterion 13, the writes (`test/works-speed.e2e-spec.ts`, run alone), numbers in `## Result`

### B. What readers see

- [x] **6. The search** (`src/catalog/search.service.ts`, `search.dto.ts`)
  - Tests: `test/search.e2e-spec.ts`: criteria 1, 2, 9; the equivalence suite with pairs added
- [ ] **7. Speed** (plan, « Speed »): the fixture's 400 pairs and the line `pairedTitle`; three runs, medians in `## Result`. Do not go on while a line is over
- [x] **8. The page** (`src/catalog/books.service.ts`, `book-page.dto.ts`, `in-stock-copies.ts`, `works.ts`)
  - Tests: `test/books.e2e-spec.ts`: criterion 3, a copy sold out in the title's language
- [x] **9. Requests, the message and the exact copy** (`src/catalog/works.ts`, `isWork`; `src/catalog/book-offers-read.ts`; `src/requests/request-sweeps.service.ts`, `foundMessage`; no change in `src/cart/`, `src/orders/`)
  - Tests: `test/seller-requests.e2e-spec.ts`, `test/reader-requests.e2e-spec.ts`: criteria 7 (the late link), 11, 15, fr and en; `test/checkout.e2e-spec.ts`: criterion 10; `test/seller-listings.e2e-spec.ts`: criterion 11
- [x] **10. Contract and web**: `pnpm run generate:api`, then `apps/web/`: `components/catalog/{languages-line,book-card,book-titles}.tsx`, `components/search/use-live-search.ts`, `app/[locale]/(reader)/books/[slug]/{page,offer-row}.tsx`, `messages/{fr,en}.json`, `lib/client-messages.ts` if needed
  - Tests: `__tests__/search-listings.test.tsx`, `live-search.test.tsx`, `book-page.test.tsx`, `title-aliases.test.tsx`, `json-ld.test.tsx`, `seo-metadata.test.ts`; fr and en; the phone's bar (criteria 9, 10)
- [x] **11. Rule P5** in `docs/product/business-rules.md`: « … toutes langues confondues, sous le titre de la langue du site quand le lien entre les titres est sûr (story 15-12) »

## Validation

- [x] `heavy pnpm run typecheck`, `pnpm run lint`, `pnpm run lint:deps`
- [ ] Browser check with cdt, through `binah-heavy binah-serve`, at 390 and 1440 px, `/fr` and `/en` (criterion 14); servers stopped after
- [ ] `binah-heavy ai-flow verify --story`, once, at the end

## Human to-do

- [ ] (before: deploy) `OPEN_LIBRARY_CONTACT` set on the API host, and in the local `.env` to see links arrive: without it 15-05's job does nothing, and only two shops can join two titles. No test needs it.
- [ ] (before: deploy) The migrations take `EXCLUSIVE` locks with a 5 s `lock_timeout` (readers pass). If the second or the third one is cancelled, nothing of it is applied: `prisma migrate resolve --rolled-back` with its name (`20261231175000_title_vouchers_and_found_books` or `20261231180000_one_book_two_titles`), then deploy again.
- [ ] (after: deploy) Once, when the new API serves, on the production database: a draft the previous code published during the deploy, after the migration, has no vote for its title. `UPDATE "BookTitleAliasVoucher" v SET "publishedAt" = CURRENT_TIMESTAMP FROM "BookTitleAliasClaim" c JOIN "Listing" l ON l."id" = c."listingId" WHERE c."aliasId" = v."aliasId" AND c."storeId" = v."storeId" AND v."publishedAt" IS NULL AND l."publishedAt" IS NOT NULL;` (run again if it is cancelled by a deadlock).

## Result

Built on start commit `34b5b701`. Status stays in-progress: what is below under « Due » is not done.

**Done.** A French and an English title whose link is sure (the owner's row, an open source, or two shops) are one work: one result, one page, one copy list, under the site's language. The removal separates them at once and for good, requests included. Carts, holds, orders and stock do not move. Acceptance traceability: `plan.md`, « Acceptance Traceability ».

**Migrations.** `20261231170000_title_alias_source_owner` (the enum value alone), `20261231175000_title_vouchers_and_found_books` (two columns, review round 1) and `20261231180000_one_book_two_titles`, each with a rollback.

**Tests** (targeted, private database).

- API unit: 160 files, 1 651 tests passed.
- API e2e: the files of this story, of stock, search, requests, listings, orders and payments, and every migration spec; the last run of each file passed.
- Web: 134 files, 2 162 tests passed.
- Typecheck, lint (0 errors) and `lint:deps` pass on the whole repository.

**Criterion 13, the writes** (500 printings under one author, this machine loaded): publish median 80, 100 and 144 ms in three runs (max 98, 128 and 197), ten holds in 366, 503 and 645 ms. Not measured on the start commit.

**Due, not done.**

- The p95 test (criterion 13, the reads): neither before nor after. Its fixture now has 400 pairs and the line `pairedTitle`, and has **never been run**.
- The browser check (criterion 14), `ai-flow verify`, a build.
