# Tasks — Story 04-01

## Status

in-progress

## Pre-Implementation

- [x] Epic 06 landed on `develop` (it is); merge `develop` into the epic branch
- [x] Scout: every reader of `isbn`, `publisher`, `publishedYear`, `format`, `pages` (command in `plan.md`)
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing migration test on the old shape (criteria 1–3)
- [x] Schema, migration with backfill, composite FK, moved CHECKs, `editionsText` trigger and search column
- [x] Catalog reads: book page edition block, edition label, P5 counts over the work
- [x] Seed: one edition per book, one work with two editions
- [x] Web book page label; OpenAPI regenerated

## Validation

- [x] Commands of `plan.md` green, via `heavy`
- [x] Epic 06 suites and search performance test unchanged and green
- [x] `cdt` at 390 px and 1440 px on the two-edition work

## Human to-do

## Decisions

- **ISBN stored as its 13 digits** (spec: « ISBN-13 digits »; CHECK `BookEdition_isbn_13`). The backfill strips separators; a book whose ISBN is not 13 digits once stripped, or two books whose ISBNs are the same once stripped, stop the migration and are named (corrected by hand, never dropped). Visible effect: the page shows « 9782490155000 » where the seed's « 978-2-490155-00-0 » was shown. Kept after review round 1 (P3): hyphenating an ISBN-13 correctly needs the ISBN agency's range tables (group and publisher lengths vary), not a fixed pattern; a wrong grouping would be worse than none. The rollback restores the 13 digits (« lossless except an ISBN's separators », said in its header).
- **ISBN search with several editions — décidé par l'humain le 02/12** (review round 1, P2 #2; neither restricting to the edition nor keeping the mix): an ISBN query finds the work as before, but the copies of THAT edition come first (the main results) and the copies of the work's other editions follow under a heading « Autres éditions de ce livre », each labelled with its edition. API: in an ISBN search each copy ranks 0 (the ISBN's edition, found once by its unique ISBN) or 1 (another edition), the rank leads every sort (relevance, price, newest), so the keyset cursor (which already carries the rank) keeps the groups across pages; a rank-1 item carries `edition` (publisher, format, year). Web: one list, the heading is a list item before the first labelled copy (`desktop:col-span-full`), wherever it falls (a later page included); when the ISBN's edition has no copy in stock, « Aucun exemplaire de cette édition n'est en stock pour l'instant. » above the heading (no empty block). A title, author or publisher search is unchanged (the work, every edition, no label). The live search ranks the same way, without the heading. `catalogEditions` is sent to the browser on /search and /stores (« Le rayon » searches too).
- **The editions' search text under concurrency** (review round 1, P2 #1): the trigger locks the work's row (both works, in id order, for an edition moved between works) before computing, in its own statement, so a writer that waited for another's lock sees that one's committed edition. The migration was edited rather than followed by a second one: it has landed nowhere (only this story's own databases, whose function was replaced by hand with the same `CREATE OR REPLACE`).
- **Two editions that would read alike** (review round 1, P3): on the book page, editions sharing publisher, format and year each add their ISBN to the label (« … · ISBN 9782708705550 »); an edition no other reads like keeps the short label. The search's other-edition labels stay short (an ISBN search already names one ISBN).
- **Search approach of plan.md kept**: `Book.editionsText` (each edition's publisher and ISBN, oldest first), kept by the trigger `BookEdition_search_text` on edition insert, delete and update of `bookId`/`publisher`/`isbn`; `searchText` stays generated, now `binah_book_search_text(title, author, editionsText)` (same layout as before for a one-edition work). The 06-02 performance test stays within its 100 ms budget (below), so the edition-level join alternative was not needed. Every function is schema-qualified (restricted search_path test extended to an edition write).
- **The label only when the work has several editions**: the API sends `edition` (publisher, format, year) on the shown copy, `otherCopies[]` and `sameShopCopy` only then (optional, like `otherShopsCount`), so a one-edition book's response is unchanged. Label « Présence Africaine · poche · 1971 » built by the web from `catalogEditions` (lower-case formats), on its own line in the copy's price row, under the shop in « D'autres boutiques l'ont », and in the same-shop link.
- **Reference block with no copy**: the work's only edition, or every field null when it has several (no edition is privileged).
- **Deleting a work deletes its editions** (`onDelete: Cascade`); a copy still blocks it (`Listing_editionId_bookId_fkey` RESTRICT, `ON UPDATE CASCADE` so an edition moved to another work in 04-05 carries its copies' `bookId`).
- **Seed**: Ville cruelle has two editions (Présence Africaine poche 1971 at Rive du Wouri, Éditions Africaines broché 1954 at Les Bouquins d'Essos); no invented ISBN. Seed editions are matched by order (oldest first), so a second run changes nothing (checked: 28 books, 29 editions, 45 listings before and after).
- Test fixtures: `test/fixtures/works.ts::createWork` writes a work with its one edition; the epic 06 suites changed only their fixtures (`editionId` on each copy), plus the restricted-search_path test calling the 3-argument function.

## Result

- Migration `20261202130000_book_editions` (create, backfill, composite FK, moved CHECKs, trigger, search column), rollback `prisma/rollbacks/20261202130000_book_editions.down.sql`; schema, seam (`bookCopies` answers `editionId`), book page service and DTO, seed, web `edition-label.tsx`, OpenAPI regenerated. `prisma migrate diff` from the migrated database to the schema: empty.
- Red before the change (`pnpm exec vitest run --config ./vitest.config.e2e.ts test/migrations/book-editions.e2e-spec.ts`, no migration yet):

  ```
  FAIL  test/migrations/book-editions.e2e-spec.ts > … > the rollback folds the editions back into the books, and refuses a work with two
  Error: ENOENT: no such file or directory, open '…/apps/api/prisma/rollbacks/20261202130000_book_editions.down.sql'
  Test Files  1 failed (1)
       Tests  4 failed (4)
  ```

  Web (`pnpm exec vitest run __tests__/book-page.test.tsx`, before `edition-label.tsx`): `× edition label only with several editions`, `× each other shop's copy, and the same shop's copy, name their edition`, `× an edition with only some values says only those` — `Tests 3 failed | 26 passed (29)`.
- Behaviour broken on purpose, then restored (books.service.ts: no label ever; P5 counting only the copy's edition): `× names the copy's edition when the work has several` (`expected undefined to deeply equal { …(3) }`), `× last copy counts other shops of every edition` (`expected … to match object { lastCopy: true, otherShopsCount: 1 }`); restored: `3 passed`.
- Search performance test of 06-02, run with `CI=true` via `heavy` (load ~2): passed, p95 ms `{"fiveLettersOrMore":26,"oneOrTwoLetters":37,"sixWords":26,"threeOrFourLetters":24,"suggestTwoLetters":39,"suggestSixWords":18,"filteredBroad":46,"rayonAlone":63,"rayonNewest":67,"cityPriceDesc":80}` (budget 100).
- Rollback tested on `binah_e0401` inside a transaction rolled back at the end: refused on the seed (« Works with two or more editions, cannot fold back: ville-cruelle »); with the second edition removed it restored the 06-02 columns and search text and deleted its `_prisma_migrations` row.
- Browser (`cdt`, `e0401.localhost:3170`): Ville cruelle's two copies at 390 and 1440 px — reference block and label follow the copy (« Présence Africaine · poche · 1971 », « Éditions Africaines · broché · 1954 »); the Éditions Africaines copy shows « Si celui-ci part, 1 autre boutique l'a » (the other edition's shop); Les Impatientes (one edition): no label. A one-off hydration warning on the first load did not come back on the second run.

### Round 1 fixes (review `0401-r1.md`: 0 P0 / 0 P1 / 2 P2 / 5 P3), each red then green

- P2 #1 trigger lost update — `test/migrations/book-editions.e2e-spec.ts::two transactions adding editions of one work at once` (two pg clients, the second waits on the first's lock). Red on the previous migration: `AssertionError: expected 'sans reference anonyme charlie' to be 'sans reference anonyme bravo charlie'`; green with the lock.
- P2 #2 ISBN search (human decision above) — API `search.e2e-spec.ts::the ISBN's own copies first, then the work's other editions, each labelled; every order, every page` (30 copies over two pages in 4 sorts, the reverse ISBN, a title search unchanged, the live search). Red on the previous search service: `AssertionError: relevance: expected [ 'isbn', 'isbn', 'isbn', …(27) ] to deeply equal [ 'isbn', 'isbn', 'isbn', …(27) ]`. Negative: `a one-edition ISBN: no other edition, no label`. Web `search-listings.test.tsx` (heading after the ISBN's copies, on a later page, the « aucun exemplaire » line, none for one edition) — red on the previous list: 3 failed; `client-messages.test.ts::/search gets the edition labels…` red (`catalogEditions` not sent), then green. Browser: below.
- P3 duplicate ISBNs once normalised — `…::two ISBNs that are the same once normalised stop the migration, naming both books`. Red: `expected 'error: duplicate key value violates u…' to match /Books whose ISBNs are the same once n…/`.
- P3 missing tests — `…::an ISBN that is not 13 digits stops the migration, naming its book` and `…::an edition moved to another work takes its copies along and both works' search text follows`; proven by breaking the guard (RAISE removed) and the cascade (`ON UPDATE NO ACTION`): both red (`expected 'error: new row for relation "BookEdit…' to match /Books whose ISBN is not 13 digits…/`), green restored.
- P3 hyphenation — kept, recorded above; rollback header says « lossless except an ISBN's separators ».
- P3 search_path test — now asserts the edition update touched the seed's 2 editions (`expect(editions).toBe(2)`). Red with the former prefixed WHERE run alone: `expected +0 to be 2`.
- P3 alike labels — `books.e2e-spec.ts::two editions that would read alike are told apart by their ISBN`, red without the ISBN (`expected { …(3) } to deeply equal { …(4) }`); web `book-page.test.tsx::two editions that would read alike: each label adds its ISBN`, red without it.
- The search file runs near the API's 120 requests/min: the new ISBN tests read the search service directly (as the performance test does), one HTTP call left for the response shape.
- Performance test of 06-02 re-run with `CI=true` via `heavy` after the search change: passed, p95 ms `{"fiveLettersOrMore":33,"oneOrTwoLetters":44,"sixWords":24,"threeOrFourLetters":21,"suggestTwoLetters":43,"suggestSixWords":24,"filteredBroad":46,"rayonAlone":63,"rayonNewest":67,"cityPriceDesc":72}` (budget 100).
- Browser (`cdt`, ISBN set on the dev seed's Présence Africaine edition for the check, then removed): `/search?q=9782708701231` at 390 and 1440 px — the Présence Africaine copy, then « Autres éditions de ce livre » and its description, then the Éditions Africaines copy labelled « Éditions Africaines · broché · 1954 ». The dev overlay's one console error is a hydration mismatch on `<html>` from a browser extension (`data-gr-ext-installed`, `data-new-gr-c-s-check-loaded`), not the app.

### Rollback Notes

- Code: revert the merge. Data: `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f apps/api/prisma/rollbacks/20261202130000_book_editions.down.sql` folds each edition back onto its book, restores the 06-02 search column and forgets the migration; it refuses (nothing changed) once a work has two or more editions (the dev seed's Ville cruelle, or after 04-04): then restore the pre-migration backup.
- Files: `apps/api/prisma/{schema.prisma,seed.ts,migrations/20261202130000_book_editions,rollbacks/…}`, `apps/api/src/catalog/{books.service,book-page.dto,in-stock-copies,search.service}.ts`, `apps/web/app/(reader)/books/[slug]/{page,other-copies,edition-label}.tsx`, `apps/web/messages/fr.json` (`catalogEditions`), generated OpenAPI files, tests.
