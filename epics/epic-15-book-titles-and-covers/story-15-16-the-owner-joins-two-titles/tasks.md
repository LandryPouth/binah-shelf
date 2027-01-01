# Tasks — Story 15-16

## Status: in-progress

Right after 15-12. In order; tests first, seen failing; then the named files only. Paths without a prefix are under `apps/api/`.

## Pre-Implementation

- [ ] Read `spec.md`, `plan.md` and 15-12's final `binah_title_pairs` (a function for the rule on numbers?), `src/catalog/title-aliases/title-aliases.ts`, `src/listings/title-alias-removal.controller.ts`, `src/catalog/works.ts`
- [ ] Check that `OWNER` is in the database and ranked first (15-12's test with a row written by hand)

## Implementation

- [ ] **1. The link and its routes** (`linkTitles`, `titleCandidates`; `src/listings/title-links.controller.ts`; `src/admin/journal-kinds.ts`, `packages/shared/src/audit.ts`; `joinable` in `src/catalog/books.service.ts`, `book-page.dto.ts`)
  - Tests: `test/title-aliases.e2e-spec.ts`: criteria 1 to 5 and 7; each refusal, nothing written; the journal line; two owner links; a title in two languages; 500 titles under one author; 15-12's criterion 5 pairs through the list and the link. `test/title-links.e2e-spec.ts`: a source after the owner's link. `test/reader-requests.e2e-spec.ts`: the answers back, a request found again with one message. `test/books.e2e-spec.ts`: `joinable`
- [ ] **2. Crossings**
  - Tests: `test/works.e2e-spec.ts`: criterion 6; one deterministic test: a second session holds the author's lock, `linkTitles` waits on class 506 and holds no `Book` row
- [ ] **3. Contract and web**: `pnpm run generate:api`, then `apps/web/`: `components/catalog/{book-titles,join-titles}.tsx`, `lib/title-aliases.ts`, `messages/{fr,en}.json`
  - Tests: `__tests__/title-aliases.test.tsx`: the list, loading, failed, empty, a book already joined, refused, without the second factor, a book that cannot be joined, the two confirmations' sentences, fr and en; `audit-actions.test.ts` stays green

## Validation

- [ ] `heavy pnpm run typecheck`, `pnpm run lint`, `pnpm run lint:deps`
- [ ] Browser check with cdt, through `binah-heavy binah-serve`, at 390 and 1440 px, `/fr` and `/en` (criterion 9); servers stopped after
- [ ] `binah-heavy ai-flow verify --story`, once, at the end

## Human to-do

None blocks. After the deploy, only if wanted: join « Une vie de boy » and « Houseboy » from the page.

## Result
