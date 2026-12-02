# Plan — Story 04-01

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` (`Book`, new `BookEdition`, `Listing.editionId`), a new migration `apps/api/prisma/migrations/<ts>_book_editions/migration.sql` (create, backfill, composite FK, move CHECKs, search columns, trigger);
- `apps/api/src/catalog/{search.service,in-stock-copies,books.service,book-page,book-page.dto,catalog-copies.service,home.service}.ts`;
- `apps/api/prisma/seed.ts` (one edition per book; one work with two editions);
- tests: `apps/api/test/{books,search,home,shelf,stores}.e2e-spec.ts`, `apps/api/test/migrations/` (a backfill test like `condition-alignment.e2e-spec.ts`), `apps/web/__tests__/book-page.test.tsx`;
- `apps/web/app/(reader)/books/[slug]/page.tsx` and its copy components (edition label), `apps/web/messages/fr.json` (`catalogEditions`);
- regenerated `apps/api/openapi.json`, `packages/openapi-client/src/schema.ts`.

Search anchors: `binah_book_search_text`, `SEARCH_TEXT`, `searchTitle`, `inStockCopies`, `otherShopsCount`, `lastCopy`, `publishedYear`.

Execution mode: `STRICT` (a migration with backfill under every reader path; a search index change). Scout pre-step: `yes` — list every reader of the moving columns first: `rg -n "isbn|publisher|publishedYear|format|pages" apps/api/src apps/api/test apps/api/prisma apps/web --glob '!**/generated/**'`.

Avoid: identity, shops, phone-verification; the seller pages (04-02).

Validation focus: backfill exactness (a migration test on a database with the pre-migration shape), no epic 06 expectation weakened, search p95, the composite FK.

## Technical Notes

- Search: generated columns cannot read another table. Planned approach: `Book.editionsText` (plain column) kept by a trigger on `BookEdition` insert/update/delete (normalised publishers and ISBN digits of the work's editions); `Book.searchText` stays a generated column, now `binah_book_search_text(title, author, editionsText)`. If the performance test says otherwise, the alternative (an edition-level match joined in the search CTE) is chosen and recorded in Decisions.
- The seam keeps `l."bookId"`: no change to `inStockCopies` joins; the copy's edition columns are read only for the page's copies (the narrow/full split of 06-02).
- Dropped `Book` columns: data moved first, then dropped, in one migration; the migration test seeds the old shape.
- Moderation columns (status, proposer) are **not** added here: story 04-04 adds them.

## Decisions

- Décidé par l'humain le 02/12: `BookEdition` now; the migration and backfill come first; listings attach to an edition.
- Décidé par l'humain le 02/12 (outcome asked by the coordinator): the book page stays the work, one shop's copy (P5); editions are shown as the copy's label, not as a list.
- `Listing.bookId` kept with a composite FK instead of dropped: epic 06's seam and the shelf join on it; the FK makes a mismatch impossible. Reconsidered only if it costs more than it saves.
- No cover image on the edition (rule P4, brief §5.5); flagged to the human through the coordinator, non-blocking.
- open-promise: « the epic 06 suites pass » is bounded by the named suites on `develop` at the story's start, not an open input class.

## Test Plan

- TDD: migration test (old shape → backfill → assertions), DB refusals (FK mismatch, duplicate ISBN), search by publisher and ISBN, book page edition label and P5 counts across editions.
- Run the whole epic 06 suite and the search performance test via `heavy`.
- Browser: `cdt` on the two-edition seed work at 390 and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | backfill | `apps/api/test/migrations/book-editions.e2e-spec.ts::one edition per book, listings repointed, columns gone` |
| 2 | composite FK | `apps/api/test/migrations/book-editions.e2e-spec.ts::a listing cannot mix work and edition` |
| 3 | unique ISBN | `apps/api/test/migrations/book-editions.e2e-spec.ts::two editions cannot share an ISBN` |
| 4 | epic 06 suites | `apps/api/test/{search,books,home,shelf,stores}.e2e-spec.ts`, `apps/web/__tests__/*` (unchanged expectations) |
| 5 | search by publisher / ISBN | `apps/api/test/search.e2e-spec.ts::finds a copy by its edition's publisher and ISBN` |
| 6 | edition label | `apps/api/test/books.e2e-spec.ts::names the copy's edition when the work has several`; `apps/web/__tests__/book-page.test.tsx::edition label only with several editions`; `cdt` |
| 7 | P5 across editions | `apps/api/test/books.e2e-spec.ts::last copy counts other shops of every edition` |
| 8 | search p95 | the 06-02 performance test in `apps/api/test/search.e2e-spec.ts` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge and restore the database from before the migration (a down migration would have to fold editions back into books; with one edition per book before 04-04 this is lossless, after it is not).
