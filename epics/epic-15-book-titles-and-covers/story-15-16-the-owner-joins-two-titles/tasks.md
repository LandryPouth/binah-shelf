# Tasks — Story 15-16

## Status: done

Right after 15-12. In order; tests first, seen failing; then the named files only. Paths without a prefix are under `apps/api/`.

## Pre-Implementation

- [x] Read `spec.md`, `plan.md` and 15-12's final `binah_title_pairs` (a function for the rule on numbers?), `src/catalog/title-aliases/title-aliases.ts`, `src/listings/title-alias-removal.controller.ts`, `src/catalog/works.ts`
- [x] Check that `OWNER` is in the database and ranked first (15-12's test with a row written by hand)

## Implementation

- [x] **1. The link and its routes** (`linkTitles`, `titleCandidates`; `src/listings/title-links.controller.ts`; `src/admin/journal-kinds.ts`, `packages/shared/src/audit.ts`; `joinable` in `src/catalog/books.service.ts`, `book-page.dto.ts`)
  - Tests: `test/title-aliases.e2e-spec.ts`: criteria 1 to 5 and 7; each refusal, nothing written; the journal line; two owner links; a title in two languages; 500 titles under one author; 15-12's criterion 5 pairs through the list and the link. `test/title-links.e2e-spec.ts`: a source after the owner's link. `test/reader-requests.e2e-spec.ts`: the answers back, a request found again with one message. `test/books.e2e-spec.ts`: `joinable`
- [x] **2. Crossings**
  - Tests: `test/works.e2e-spec.ts`: criterion 6; one deterministic test: a second session holds the author's lock, `linkTitles` waits on class 506 and holds no `Book` row
- [x] **3. Contract and web**: `pnpm run generate:api`, then `apps/web/`: `components/catalog/{book-titles,join-titles}.tsx`, `lib/title-aliases.ts`, `messages/{fr,en}.json`
  - Tests: `__tests__/title-aliases.test.tsx`: the list, loading, failed, empty, a book already joined, refused, without the second factor, a book that cannot be joined, the two confirmations' sentences, fr and en; `audit-actions.test.ts` stays green

## Validation

- [x] `heavy pnpm run typecheck`, `pnpm run lint`, `pnpm run lint:deps`
- [x] Browser check (cdt, then again with Playwright and the Chromium on disk after review round 2), through `binah-heavy binah-serve`, at 390 and 1440 px, `/fr` and `/en` (criterion 9); servers stopped after
- [x] `binah-heavy ai-flow verify --story`, at the end (`.coding-flow/runs/2027-01-01T12-29-23-830Z-verify.json`)

## Human to-do

None blocks. After the deploy, only if wanted: join « Une vie de boy » and « Houseboy » from the page.

## Result

Done (01/01/2027). The nine criteria of the spec are ticked; the proof of each is in the plan's « Acceptance Traceability ».

- Full verify green: `.coding-flow/runs/2027-01-01T12-29-23-830Z-verify.json` (typecheck, test, lint, lint:deps; commit `6ad4e8e9`). It warns that criteria 4 and 7 changed: the owner's link no longer asks volumes or numbers to agree (plan, « Decisions »).
- An earlier full verify was red, on a speed test only (`test/works-speed.e2e-spec.ts`, 15-12's criterion 13), with two verifies running at once on the machine. Run alone, it passes.
- Rollback: revert the pull request; the previous API runs unchanged on the migrated database. To undo the database too, run `apps/api/prisma/rollbacks/20270101000100_owner_link_any_volume.down.sql`, before the rollback of `20261231213200`: a pair of two volumes that the owner had joined then ends (its titles stay).

- API: `linkTitles` and `titleCandidates`, `GET /v1/admin/title-links/candidates`, `POST /v1/admin/title-links` (admin with the second factor), `TITLE_ALIAS_ADDED` in the journal, `joinable` on the book page, errors `TITLES_NOT_LINKABLE` and `TITLE_ALREADY_JOINED`.
- Migration `20270101000100_owner_link_any_volume`, with its rollback: the pair function skips the volume and number tests for the owner's link only (plan, « Decisions »).
- Web: « Réunir avec un autre titre » under the title (admin), the list and its confirmation, fr and en; the removal's sentence now says only the owner can join the two again.
- Tests: 15-12's recomputation (`test/fixtures/stock-summary.ts`) states the same exemption; the removal's sentence asserted in `book-page.test.tsx` is the new one; web book fixtures gain `joinable`. No assertion loosened.
- Each rule broken on purpose once, a test turning red: the admin guard, the lock before the writes, the run again after a deadlock, « already joined by the owner » writing nothing, languages, one key, one partner each, the earlier links removed, every printing's removal lifted, a row already there lifted to `OWNER`, the own work left out of the list, one line per title, `joinable`; in the web, admin only, no button with a partner or a book that cannot be joined, a joined title disabled, the list read again after a refusal, nothing posted before the confirmation. The author's rule alone is also held by the final database check (same 409): the test turns red with both removed.
- Browser check (criterion 9): cdt on a private seeded database, 390 and 1440 px, `/fr` and `/en`: join, remove, join again, by keyboard alone at 1440 px; no sideways scroll, the list scrolls in the drawer and the window with its bar at the edge, no console error. Servers stopped.

Targeted runs: API unit (`src/admin`, `src/catalog`, `src/common`) 829/829; the eight e2e files the story touches or leans on 210/212, then `title-links.e2e-spec.ts` alone 17/17 twice; the touched web tests 205/205; typecheck, lint, lint:deps, `generate:api` (no diff) and `launch-checklist --check` green.

Left open, none blocking:

- The two failures of the eight-file run were 15-05 tests of `title-links.e2e-spec.ts`, order only: they sort by `createdAt`, which the raw alias insert takes from the transaction's start, so two titles written by one run of the job can tie. Neither the insert nor those tests are changed here; not run on develop.


Review round 1 (PASS, 01/01/2027), every finding fixed (plan, « Review findings »):

- Joining takes away the owner's earlier link written on a third book, whatever that book's author, or the kept title, was corrected to since; not one whose title still names another title of the author.
- The button, the list and the join work from the page of a printing in neither French nor English when its title has one in them (`/en` of a French title).
- Web: a crossed write reads « could not be joined, try again »; a refusal reads the page again too; after a join or a removal the focus goes to the admin's block under the title.
- Proven: each fix broken on purpose turns its test red. `title-aliases`, `works`, `title-links`, `books` and `one-book-two-titles` e2e ran (the first file 47/47 once its two new tests were set right; the four others green); web `title-aliases`, `book-page`, `session-client` and `books-client` 137/137; API and web typecheck and lint, `lint:deps`, `generate:api` (one description). `title-aliases` and `works` again on the committed code: 121/121. No browser check of the focus.

Review round 2 (PASS, 01/01/2027): seven P3, six fixed, one left (plan, « Review findings »).

- A refused or failed join leaves the focus in the list (the picked title is `aria-disabled` while the join runs, not `disabled`); after the last title's removal with nothing to join, the page's `h1` takes it. Both tests were seen red on the old code.
- develop merged (08-04's ledger, whose migration sorts before this story's). Then web `title-aliases` and `book-page` 111/111; API and web typecheck, `lint:deps` green; `generate:api` no diff. API and web lint green before the merge, not run again. No database test: the API change is one comment.
- Browser check (criterion 9), fresh `binah_s1516_browser`, 390 and 1440 px, `/fr` and `/en`: join, remove, join again (1440 by keyboard alone, focus visible on the block, next Tab on the next button); « Annuler » back on the picked title; a join refused after a second tab's, both when the picked title and when the page's own title got a partner; `/en` of a French title whose oldest printing has no language; the second factor expired before opening the list and while it was open; the last title removed on a German book; a reader, no button; 14 titles scroll with the bar at the panel's edge, no sideways scroll. Console: only the expected 403 and 409 of the refusals.
- develop merged a second time (15-14, 08-14): web `title-aliases`, `book-page` and `audit-actions` 119/119, `title-aliases` and `books` e2e 76/76 on `binah_s1516f2_test`, API and web typecheck and lint, `lint:deps` green; `generate:api` no diff.
- Seen, not changed: while the list loads, its window's close button is the one thing that can take the focus, so « Fermer » shows at its top corner until a Tab.
