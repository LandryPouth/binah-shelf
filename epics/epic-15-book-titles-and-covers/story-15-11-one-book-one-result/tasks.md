# Tasks — Story 15-11

## Status: done

Do them in order. In each, write the tests first and see them fail. After each, run the named files only. Paths without a prefix are under `apps/api/`.

## Pre-Implementation

- [x] Read `spec.md`, `plan.md` (« Locks » twice), 15-03's first decisions, migration `20261207130000_book_stock_summary` in full
- [x] Write in `## Result` the p95 numbers of `develop`: `CI=true binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/search.e2e-spec.ts -t "p95"`

## Implementation

### Checkpoint A: the database and the locks

- [x] **1. The group** (plan, migration 1, 2, 4, 6, 7)
  - Tests: `test/works.e2e-spec.ts` (new), `test/migrations/one-book-one-result.e2e-spec.ts` (new, modelled on `test/migrations/book-stock-summary.e2e-spec.ts`)
  - Files: `prisma/migrations/20261230120000_one_book_one_result/migration.sql`, `prisma/rollbacks/20261230120000_one_book_one_result.down.sql`, `prisma/schema.prisma`
  - Cases for the key: accents and spaces; « Newport, Cal »; « Thaler et Sunstein », « Thaler & Sunstein »; an initial more; every author of the spec's « names nobody » list, in capitals and with a typographic apostrophe; an empty title; a Cyrillic author; same title, other author
  - Cases for the group: unknown language; three printings; a title corrected in, then out; a title corrected to an author that names nobody; the oldest deleted; rayon null then filled; `createMany` of both printings in one statement; an older `createdAt` inserted later
- [x] **2. The summaries per work** (migration 3, 5, 7, 8)
  - Tests: `test/works.e2e-spec.ts`; `test/book-stock-summary.e2e-spec.ts` (green, unchanged); `src/catalog/summary-writes.spec.ts`
  - Files: the same migration, `test/fixtures/stock-summary.ts` (the recomputation per work and scope)
  - Cases: one shop with both languages and two conditions; unknown language only in `'*'`; last French copy sold (its row goes, `'*'` stays); shop suspended, then approved; language corrected on a printing in stock; head of the work deleted
- [x] **3. The locks and the retries** (plan, « Locks »)
  - Tests: `test/works.e2e-spec.ts` (criteria 11 and 13); `test/isbn-facts.e2e-spec.ts` and `test/my-books.e2e-spec.ts` get one crossing case each, their existing cases unchanged
  - Files: `src/catalog/works.ts` (new, `lockWorks`), `src/catalog/book-resolution.ts` (`resolveBook`), `src/catalog/isbn-facts/isbn-facts.service.ts` (`correct`), `src/listings/my-listings.service.ts` (`remove`), `src/catalog/public/index.ts`
  - Cases: opposite carts over the two printings of one work; a hold on the last copy during a regroup; the five calls of criterion 13, twenty rounds; the forced deadlock on « Corriger » and on « Supprimer »
  - **Commit. Checkpoint A can be reviewed.** `pnpm --filter @binah/api exec vitest run src/catalog` and `heavy pnpm run typecheck` green

### Checkpoint B: what readers see

- [x] **4. The search, from the copies** (`src/catalog/search.service.ts`, `in-stock-copies.ts`, `works.ts`, `search.dto.ts`)
  - Tests: `test/search.e2e-spec.ts`, criteria 1, 2, 4, 5, 6, with `useStockSummary = false`
  - Cases: a match by one printing's publisher, ISBN or other title; `lang` fr, en, absent; language filter with city, condition, price, shop; cursor in the four sorts; a shop's list still one item per copy
- [x] **5. The search, from the summary** (`summaryPath`, `book-stock-summary.ts`)
  - Tests: extend the equivalence suite of `test/search.e2e-spec.ts` first (every third book with a second printing), see it fail, then write
- [x] **6. Speed** (plan, « Speed, measured »): the p95 fixture and its three new lines, every line under 100 ms; numbers of `develop` and of the branch in `## Result`. Do not go on while a line is over
- [x] **7. The live search** (`suggest` in `search.service.ts`): total, author rows by compared author, `languages`. Run the p95 test again: `suggestTwoLetters` and `suggestSixWords` are its lines
- [x] **8. The book page API and the other titles** (`books.service.ts`, `book-page.ts`, `book-page.dto.ts`, `bookOffers`, `title-aliases/title-aliases.ts`)
  - Tests: `test/books.e2e-spec.ts`, `src/catalog/book-page.spec.ts`, `test/title-aliases.e2e-spec.ts` (criterion 15)
  - Cases: either address, either locale; nothing in stock; an unknown language; the summary of the other printing; two editions alike in two languages; the rail without the other printing; a removed title typed again on the other printing
- [x] **9. Requests** (`src/requests/seller-requests.service.ts` line 233 and `describeForDraft`, `src/catalog/public/index.ts`)
  - Tests: `test/seller-requests.e2e-spec.ts`, `test/reader-requests.e2e-spec.ts`: criterion 12, both ways; « Newport, Cal » in the draft; a « Collectif » book still compared exactly
- [x] **10. The exact copy and the contract**: a test in `test/checkout.e2e-spec.ts` (criterion 8), no change in `src/cart/` or `src/orders/`; then `pnpm run generate:api`, generated files committed
- [x] **11. Web** (`apps/web/`)
  - Files: `components/catalog/languages-line.tsx` (new), `components/catalog/book-card.tsx`, `components/search/use-live-search.ts`, `app/[locale]/(reader)/books/[slug]/page.tsx` and `offer-row.tsx`, `lib/seo.ts`, `messages/{fr,en}.json`, `lib/client-messages.ts`
  - Tests: `__tests__/search-listings.test.tsx`, `live-search.test.tsx`, `book-page.test.tsx`, `seo-metadata.test.ts`, `json-ld.test.tsx`
  - Cases: fr and en; one language: no line, no language on the rows, the tag as today; « Dernier exemplaire » per language; the two canonicals
- [x] **12. Rule P5** in `docs/product/business-rules.md`: « une carte de livre = un livre, toutes langues confondues (story 15-11) »

## Validation

- [x] `heavy pnpm run typecheck`, `pnpm run lint`, `pnpm run lint:deps`
- [x] Browser check with cdt, through `binah-heavy binah-serve`, at 390 and 1440 px, `/fr` and `/en` (criterion 10); servers stopped after
- [x] `binah-heavy ai-flow verify --story`, at the end (green on the third run, see « Result »)

## Human to-do

- [ ] (before: deploy) 15-11: deploy at a quiet hour. Its migration is applied by the usual `prisma migrate deploy`; while it runs, every write of a copy, a shop or a book waits, and so does every read of `Book` (search, book pages): about 12 s for 20 000 printings (measured by the final review).
  It is one transaction. If a transaction still crosses it (a publish that had written its book before its copy, one that had only read a book and then locks its copy, or a shop suspension under way), Postgres may cancel the migration: nothing is applied, run it again, that is `prisma migrate resolve --rolled-back 20261230120000_one_book_one_result`, then deploy. The rollback script is cancelled more easily (a write that holds its shop and then locks its copy): nothing is applied, run it again.

## Acceptance Traceability

Paths without a prefix are under `apps/api/test/`.

1. → search.e2e-spec.ts::criterion 1: one result, its distinct shops, its lowest price, its languages, the printing of the page; apps/web/__tests__/search-listings.test.tsx::names them on its own line, after « Langues : » for a screen reader; one language: no line
2. → search.e2e-spec.ts::criterion 2: the live search says one book and one author row; criterion 4: a shop once everywhere; search.e2e-spec.ts::criterion 2: 30 works, 10 of them in two printings: 30 results, each once by page and by cursor in every sort
3. → books.e2e-spec.ts::criterion 3, 4 and 9: either address shows every copy of the work, each with its language; a shop once; one canonical per language; apps/web/__tests__/book-page.test.tsx::each row says its copy's language under the shop's place; the header has no language tag
4. → search.e2e-spec.ts::criterion 2: the live search says one book and one author row; criterion 4: a shop once everywhere; books.e2e-spec.ts::criterion 3, 4 and 9
5. → search.e2e-spec.ts::criterion 5: the language filter counts that language only; search.e2e-spec.ts::every filter, by page and by cursor, sorted by %s
6. → search.e2e-spec.ts::criterion 6: never two books in one result; works.e2e-spec.ts::two printings in two languages, and a third of unknown language, are one work headed by the oldest; « Collectif » stays alone
8. → checkout.e2e-spec.ts::story 15-11 (criterion 8): the French copy added from the grouped page is the one in the cart, the order, the stock and the shop’s parcel
9. → books.e2e-spec.ts::criterion 9: the canonical address does not move with the stock; deleted, it moves to the oldest; apps/web/__tests__/seo-metadata.test.ts::one canonical per language: the printing in that language (story 15-11)
10. → browser check, see « Result »
11. → works.e2e-spec.ts::two shops creating the two printings at the same instant: one work, its summaries right (criterion 11); works.e2e-spec.ts::a title corrected in, then out; an author corrected to one that names nobody; the oldest deleted
12. → seller-requests.e2e-spec.ts::story 15-11 (criterion 12): a request linked to one printing is answered and found by a copy of the other; « Newport, Cal » is the same book; reader-requests.e2e-spec.ts::story 15-11 (criterion 12): the sweep finds a request by a copy of another printing of its book; seller-requests.e2e-spec.ts::story 15-11: spaces left around a tapped suggestion are not another book
13. → works.e2e-spec.ts::a copy moved to a new book, a copy of that title created, a title corrected, a draft deleted and stock held, at once, twenty rounds: no 500, the summaries right (criterion 13); isbn-facts.e2e-spec.ts::story 15-11 (criterion 13): « Corriger » blocked by a write holding its work's key is run again and succeeds; my-books.e2e-spec.ts::story 15-11 (criterion 13): « Supprimer » blocked by a write holding its work's key is run again and succeeds
14. → search.e2e-spec.ts::p95 on 20 000 books: every search under 100 ms, with words, without and for suggest
15. → title-aliases.e2e-spec.ts::story 15-11 (criterion 15): one other title of two printings shows once; removed, it is gone for every printing

## Test Exemption

- `test/search.e2e-spec.ts`, three exact-card assertions: each card gained `languages: ['fr']` (new contract field).
- `test/home.e2e-spec.ts`, two exact-card assertions: each card gained `languages: []` (new contract field, empty until 15-12).
- `test/books.e2e-spec.ts`, one expected offer: gained `language: 'fr'` (new contract field).
- `apps/web/__tests__/` fixtures: gained `languages`, `language` and `addresses` for the new contract fields; no assertion changed.
- `test/migrations/no-reference-moderation.e2e-spec.ts`: the exact list of indexes of `Book` and `BookEdition` gained the migration's three (`Book_workId_idx`, `Book_workKey_idx`, `Book_work_several_idx`); the other assertions are unchanged.
- `test/request-answered-by-a-copy.e2e-spec.ts`, « criteria 3–4 »: the request now has its own title (« Le Malaise »). The fixture makes a new book of the same title and author on each call; those are now printings of one book, so an earlier test's shop counted in « found ». The assertions are unchanged.
- `test/search.e2e-spec.ts`, « rayon alone, nothing at all refused »: the expected total counts works with a copy in stock instead of books (one book, one result). Under `CI=true` the p95 books' second printings made the two differ (1995 works, 2240 books).
- `test/works.e2e-spec.ts`, « opposite carts »: 60 s instead of the 20 s default. It timed out once in the full suite; alone it takes 10 to 15 s, most of it in its own recomputation checks, its concurrent writes no more than 277 ms a round. Assertions unchanged.

## Result

A search, the live search and the book page show one book for its printings in several languages: the shops counted once, the lowest price of all, the languages named, every copy listed with its own language. The group and its summaries are kept by the database (migration `20261230120000_one_book_one_result`); no printing is merged or moved.

### Criteria proven

1 to 6, 8, 9, 11 to 13 and 15 by the tests named in « Acceptance Traceability », 10 by the browser check below, 14 by the p95 runs below (on a quiet machine; see the runs under load).

### Targeted runs, 31/12, after the merge of 08-02 and `develop` (`binah_s1511_test`, created from scratch)

- API e2e, `works`, `home`, `isbn-facts`, `my-books`, `stock-holds`, `title-aliases`, `drafts`, `seller-listings`, `seller-requests`, `reader-requests`, `books`, `book-stock-summary`, `checkout`, `request-answered-by-a-copy`, `migrations/one-book-one-result`: 261 tests, 254 passed; the 7 of `works.e2e-spec.ts` registered without accepting the terms (13-03, new on `develop`), fixed, then `works` 21 of 21.
- `search.e2e-spec.ts` as `verify` runs it: 54 passed, 1 skipped (the p95).
- Web: `connected-home`, `book-page`, `search-listings`, `live-search`, `seo-metadata`, `json-ld`, `client-messages`: 7 files, 164 passed.
- Guards: `legal-register` (with `WorkOfferSummary` and `WorkStockSummary` in `NO_PERSONAL_DATA`: ids, prices, counts and conditions of copies, no person), `terms-coverage`, `common/config`, `summary-writes`: 43 passed; `scripts/*.test.mjs`: 169 passed.
- `typecheck`, `lint`, `lint:deps`, `api:check` (no breaking change): green.
- Seen failing first: the draft with spaces around a tapped suggestion (`BOOK` instead of null); the migration case with `Book` locked first (« deadlock detected »).

### Merge

- One conflict in code, the imports of `my-listings.service.ts`: both kept (`copyPictures` of `develop`, `lockWorks` of this story). `openapi.json` and the generated client regenerated without a difference left to resolve by hand.
- Migrations: `develop`'s are all older than this one. Checked on this story's databases: an empty database with `develop`'s 75 migrations then accepts ours; the demo data brought back to `develop`'s schema by the rollback script (233 books, 228 works) accepts it again, and the groups and per-book summaries equal their recomputation.

### p95 (20 000 books, ms, budget 100)

`develop` and the branch on a quiet machine, 31/12 02:23 to 02:24, two runs of the branch. The search code has not changed since 30/12 22:32.

| Line | `develop` | branch, run 1 | branch, run 2 |
|---|---|---|---|
| fiveLettersOrMore | 31 | 36 | 34 |
| oneOrTwoLetters | 73 | 89 | 89 |
| otherTitles | 122 | 31 | 40 |
| sixWords | 37 | 39 | 46 |
| threeOrFourLetters | 39 | 37 | 41 |
| suggestTwoLetters | 66 | 94 | 85 |
| suggestSixWords | 33 | 31 | 41 |
| filteredBroad | 94 | 73 | 89 |
| wordsInLanguage | — | 96 | 89 |
| sellerEditionsTwoLetters | 74 | 17 | 17 |
| sellerEditionsWords | 58 | 13 | 14 |
| rayonAlone | 26 | 47 | 58 |
| rayonNewest | 34 | 36 | 62 |
| cityPriceDesc | 37 | 54 | 48 |
| usedInCity | 39 | 54 | 57 |
| languageAlone | — | 28 | 32 |
| languageInCity | — | 39 | 41 |

- Every line of the branch is under 100. The fixture was built in 27 to 34 s.
- `suggestTwoLetters`, `rayonAlone` and `rayonNewest` are more than 20 ms above `develop` on at least one run. No `EXPLAIN (ANALYZE, BUFFERS)` was kept for them, though `plan.md` asks for it.
- p95 as it stands: under 100 ms on a quiet machine before the merge; not measured under 100 ms since, the machine loaded each time (five runs on 31/12 from 05:11 to 07:40, load 3 to 11, the fixture built in 34 to 78 s; worst lines `oneOrTwoLetters` 284, `wordsInLanguage` 247). CI on the pull request is the judge.

### p95 after CI's red run, 31/12

GitHub CI, `develop` (run 52905419242) then the branch before the correction (run 52922764341): `oneOrTwoLetters` 73 then 100.7 (over budget), `suggestTwoLetters` 55 then 85, `fiveLettersOrMore` 26 then 36, `otherTitles` 20 then 29, `sixWords` 24 then 34, `threeOrFourLetters` 21 then 34. Causes and changes: `plan.md`, « Speed, measured ». The migration is unchanged.

Measured inside the p95 test itself (`CI=true`, a scratch copy of the file), on five freshly built fixtures: `develop`'s search code, the branch before (`a349b8a8`) and after, one query each in turn, 20 runs a line. The machine was loaded (5 to 7), so read the ratios to `develop`, not the milliseconds. p95: median of the five; median: of the 100 runs.

| Line | `develop` p95 | before | after | before, p95 ratio | after, p95 ratio | before, median ratio | after, median ratio |
|---|---|---|---|---|---|---|---|
| fiveLettersOrMore | 65 | 73 | 64 | 1.13 | 0.98 | 1.20 | 1.03 |
| oneOrTwoLetters | 182 | 227 | 189 | 1.24 | 1.03 | 1.26 | 1.03 |
| otherTitles | 58 | 68 | 65 | 1.17 | 1.13 | 1.14 | 1.06 |
| sixWords | 77 | 73 | 87 | 0.96 | 1.14 | 1.10 | 1.12 |
| threeOrFourLetters | 59 | 71 | 74 | 1.19 | 1.24 | 1.16 | 1.13 |
| suggestTwoLetters | 150 | 180 | 125 | 1.19 | 0.83 | 1.16 | 0.94 |
| suggestSixWords | 55 | 66 | 61 | 1.19 | 1.10 | 1.08 | 1.03 |
| filteredBroad | 161 | 190 | 176 | 1.18 | 1.09 | 1.25 | 0.97 |
| wordsInLanguage | 177 | 215 | 192 | 1.21 | 1.09 | 1.28 | 1.07 |
| rayonAlone | 90 | 106 | 105 | 1.18 | 1.16 | 1.30 | 1.31 |
| rayonNewest | 85 | 116 | 124 | 1.36 | 1.45 | 1.41 | 1.46 |
| cityPriceDesc | 101 | 131 | 118 | 1.30 | 1.17 | 1.40 | 1.33 |
| usedInCity | 77 | 133 | 131 | 1.74 | 1.71 | 1.66 | 1.65 |
| languageAlone | 69 | 69 | 72 | 1.01 | 1.05 | 1.14 | 1.11 |
| languageInCity | 77 | 128 | 115 | 1.65 | 1.49 | 1.56 | 1.55 |

- `oneOrTwoLetters` was 1.24 times `develop`, it is 1.03. On a quiet moment of the machine, same comparison outside the test: 57 ms on `develop`, 73 before, 59 after (lower quartile of 20 runs).
- The lines without words read the summary and are not changed by this correction: before and after differ by noise only. Their distance to `develop` (up to 1.7 times, `usedInCity`) is that of the per-work summaries.
- **The unmodified p95 test, run whole on this shared machine, is not a proof either way.** In turn, three times each: `oneOrTwoLetters` 75, 277, 85 on `develop`; 90, 95, 119 before; 124, 112, 80 after. All three versions went over the budget at least once. CI on the pull request is the judge.
- Same answers: 465 searches on that fixture (the p95 lines with a few more short words, then 400 drawn at random: words, filters, sorts, page's language, first page, next page by cursor and by number, live search, a shop's list) answered field for field as `a349b8a8` did. 365 of them were asked again of the final code, after its last change (`random_page_cost` only with a query).
- Tests on the final code: `search.e2e-spec.ts` 54 passed, 1 skipped (the p95); `works`, `books`, `book-stock-summary`, `home`, `title-aliases`, `discover` and the migrations 170 passed (49 files); `src/catalog` unit tests 135 passed; API typecheck and lint green. No test changed or added: the new paths (a work of several printings, its other titles, its author row, each facet) are those the criteria and equivalence tests already read. The full `verify` was then run again on this code: green (11:01 to 11:30).

### Full `verify`, 31/12

- 05:22 red: one e2e test, `no-reference-moderation` (the new indexes). Fixed.
- 05:41 red on `dec4c7d4`: one e2e test, `works` « opposite carts », timed out at 20 s (1220 passed). Given 60 s.
- 07:48 to 08:11 green on `2a12a0a4` (typecheck, tests, lint, `lint:deps`), load 4 to 12; run a third time on the coordinator's go. Its test step took 23 min.
- After the two fixes, `works` and `search` as `verify` runs them: 75 passed, 1 skipped; API typecheck and lint green.

### Seen with `CI=true` only (GitHub CI runs the search file that way)

- « rayon alone » failed on every run with the p95 books; fixed, seen passing with them.
- « the search index survives a restricted search_path » updates every book in one transaction of 5 s. Here the update of 20 000 books takes 3.4 s (79 ms of it in the story's stock trigger) and the test passes alone; it failed once, at 6.8 s, on a loaded machine. On `develop` the whole test takes 1.05 s on GitHub. Left unchanged.

### Browser check (criterion 10), 31/12

The agents' browser with `cdt`, demo data, `next dev`, at 390 and 1440 px on `/fr` and `/en`.

- Live search: one result, « 2 boutiques », « dès 3 000 F », « Français, anglais » (`/en`: « English, French »).
- Results: one book; « Français » 2 shops from 6 000, « Anglais » 1 shop at 3 000.
- Book page: three copies, cheapest first, each row with its language, which the buttons' names say too; « Du même rayon » without Deep Work; each language's canonical address.
- A copy added to the cart in each of the four views (the French one and the English one, from either printing's address): the cart holds that copy.
- No horizontal overflow on the search, results, book and cart screens; no console error.
- Not seen: the filter's drawer used by touch on `/en` (the filters were given by the address there and at 1440 px), a shop selling one language only, the production build.

### Rollback Notes

Revert the story's commits, then `apps/api/prisma/rollbacks/20261230120000_one_book_one_result.down.sql` (derived data only). A transaction that crosses it cancels it: run it again.
