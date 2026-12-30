# Plan — Story 15-11

## Implementation Context

- Execution mode: **`STRICT`**. A migration with triggers on `Book`, the summaries behind every search, which book a seller's copy joins, and what a request counts as found. No money and no access rule change. TDD for the group, the rollup, the search equivalence and the resolution table.
- One reviewer per round, two passes in a row to close (STRICT). Review by situations first: the list is at the end.
- Private test database: `binah-heavy` makes `binah_s1511_test` by itself, since the branch carries a migration.

## Decisions

### The design: a work key on `Book`, kept by the database

- `Book.workKey`: generated and stored, `public.binah_work_key(title, author)`: an md5 of the compared title and author, null when the author names nobody or either is empty.
- `Book.workId`: the id of the work's oldest printing (`createdAt`, then `id`); its own id when alone. No foreign key: derived.
- `Book.workRayon`: the rayon of the oldest printing of the work that has one.
- Two new summary tables, **`WorkStockSummary`** and **`WorkOfferSummary`**, rolled up from `BookOfferSummary` by the same refresh, with a column `scope`: `'*'` for all copies, or a language code for that language's copies.

`workId` is a pure function of the table's content: it can be recomputed at any time and compared.

### Alternatives refused

| Option | Why not |
|---|---|
| (a) a real `Work` table above `Book` | It would hold nothing but an id: title, author, rayon and summary belong to a printing. It adds a required foreign key to every write and fixture, rows to merge and split when a title is corrected, and orphans to clean. `workId` can become that table's key the day a work has facts of its own. |
| (c) grouping when reading only | No-word searches read one summary row per book (05-06: 66–78 ms down to 25–35 on 20 000 books, budget 100 ms). Shops cannot be added up across two rows (a shop with both languages would count twice), so each search would regroup every copy. The home, requests and the page would each repeat the rule. |
| Merging the two rows into one `Book` | Loses which copy is in which language, kills an address, cannot be undone. A no-go of the epic. |
| Moving the language to `BookEdition` | The right model on paper, but it rewrites 04-01, 04-07, 15-03, 15-05 and 15-07, and still leaves translated titles apart. |

### Why `scope` rows

- A language filter needs its own shops, prices, conditions and cities. With one row per work and language, that is the same read with `"scope" = 'fr'` instead of `'*'`: `summaryPath` keeps its shape.
- The language filter's counts read the language rows; every other count reads the rows of the chosen scope.
- Cost: about two rows per work instead of one. **Measure** (p95 test, budget 100 ms). If a no-word search goes over: first an index on `("scope")`, then one table for `'*'` and one for the languages. Never raise the budget.

### Database rules

- Lock order, everywhere: the copies' rows, their shops, the works' keys (class 506). `binah_lock_book_keys` now hashes each book's `workId`, so two printings of one work wait for each other and `inventory`'s `reserve` still takes its locks up front.
- A second advisory class, **1511**, on `hashtext(workKey) & 1023`, in key order, taken by the `Book` triggers before they read the group: two shops creating the two printings at once then see each other. Always taken before 506.
- After its locks, the refresh reads the books' `workId` again; if one changed while it waited, it locks that work too and reads again.
- A regroup refreshes the old works and the new ones.
- The old tables stay: `BookOfferSummary` is what the rollup reads (the in-stock rule stays written once in SQL), and `BookStockSummary` says whether one printing is on sale (15-03's links).
- Everything is additive: the API of `develop` runs unchanged on the migrated database, so reverting the code needs no rollback of the database.
- **Rollback**: `prisma/rollbacks/20261230120000_one_book_one_result.down.sql` drops the new triggers, functions, tables and columns, and puts back 05-06's function bodies. Lossless: derived data only. Printings created meanwhile by the new seller rule stay as normal books.

### What makes a link sure

- **This story**: same compared title and same compared author (spec, first section). Nothing else.
- **15-12** (decided here so nobody decides it again): a `BookTitleAlias` that names another printing (`linkedBookId`), not removed, whose title is still that printing's and whose authors compare equal, **and** either
  - an open source wrote it (`OPEN_LIBRARY`, `WIKIDATA`, `BNF`), or
  - two different shops vouched for it, counted over both directions of the link in `BookTitleAliasVoucher` (kept for good, so a work does not split when a shop withdraws its copy).
- One shop alone never groups two titles. 15-03 gives such a link full weight in search, a known risk; here the harm would be worse (« Une vie de boy » and « Le Vieux Nègre et la médaille » as one book).

| Situation | What happens |
|---|---|
| A link is removed (« Retirer ce titre », 15-12) | Both directions are tombstones; the work splits at once, each address shows its own copies. Nothing recreates it. |
| An author is spelled differently | Word order and `. , ; -` do not matter. Anything else keeps two results until the sheet is corrected. |
| The language is unknown | Grouped on title and author. Its copies say « Langue non précisée » and pass no language filter. |
| An admin corrects a title or an author | Regrouped in that transaction. In 15-12, a link whose title no longer matches stops counting. |
| A wrong group appears | Only possible with the same title and author, which Binah already treats as one book when a seller lists it. Correcting the wrong sheet's title or author separates them. |

### Assumptions (owner absent)

- Assumption (owner absent): criterion 1's « 3 shops » is read as « 3 copies »: the dev data has 2 shops, and criterion 4 is the rule. **To tell the owner.**
- Assumption (owner absent): the languages line shows only from two languages; one language would add a word to every card.
- Assumption (owner absent): old addresses answer in place with a canonical, no redirect: shared links keep `?listing=`, and nothing can loop.
- Assumption (owner absent): the language choice is in the address, not kept in the browser.
- Assumption (owner absent): any language answers a request. The reader picks a book in the live search and has no way to name a language.
- Assumption (owner absent): « collectif », « anonyme » and the like never group.
- Assumption (owner absent): a shared printing's language still cannot be changed by one shop (409 `BOOK_SHARED`), as today.
- Assumption (owner absent): story 15-12 runs right after this one, before 15-04.

## Targets

### Migration `20261230120000_one_book_one_result`

(Later than 08-02's and 13-03's `20261230000000_*`. Rename if a later one lands first.)

1. `binah_work_key(title text, author text) returns text`, SQL, `IMMUTABLE`, `SET search_path = pg_catalog, public`, qualified names (as `binah_book_search_text`). Checked read-only on the dev database, this expression groups exactly the five pairs (233 books, 228 works) with no rayon conflict:
   - title: `btrim(regexp_replace(public.binah_normalise(title), '\s+', ' ', 'g'))`;
   - author: words of `regexp_replace(public.binah_normalise(author), '[[:space:].,;-]+', ' ', 'g')`, empty ones dropped, joined in `COLLATE "C"` order;
   - `md5(title || chr(31) || author)`; null for an empty title, or an author in the spec's list. Compare that list in the **sorted** form (« various authors » is `authors various`).
   - No `[:alnum:]`: with a C locale it drops non-Latin letters.
2. `Book`: `workKey` (generated, stored), `workId uuid`, `workRayon "Rayon"`, indexes on `workKey` and `workId`. Backfill in one set-based `UPDATE`, then `CHECK ("workId" IS NOT NULL)`. In `schema.prisma` the three are optional and `@ignore`, as `searchText`. Raw SQL leaves `updatedAt` alone: the sitemap's dates do not move.
3. Trigger `Book_work_default`, `BEFORE INSERT` per row: `workId := id`, `workRayon := rayon`.
4. Statement triggers on `Book` with transition tables, as 05-06's: after insert, after update (only rows whose `workKey` or `rayon` changed), after delete. They take the 1511 keys of the old and new `workKey`s, then set `workId` and `workRayon` where they differ, set-based (20 000 books in four `createMany`). Transition tables forbid `UPDATE OF`: compare the rows. The trigger's own `UPDATE` changes neither `workKey` nor `rayon`, so it does not loop.
5. `WorkOfferSummary`: `workId`, `scope`, `storeId`, `condition`, `city`, `rayon`, `shopConditionBits`, `minPriceXaf`, `maxPriceXaf`, `newestAt`, `coverListingId`, `coverCreatedAt`; key `(workId, scope, storeId, condition)`; index and cascade on `storeId`.
   `WorkStockSummary`: the columns of `BookStockSummary` with `workId`, `scope` for `bookId`, `language`; key `(workId, scope)`.
   `scope`: `CHECK ("scope" = '*' OR "scope" ~ '^[a-z]{2}$')`. No foreign key on `workId`.
6. `binah_refresh_work_stock(work_ids uuid[])`: delete then insert from `BookOfferSummary` joined to `Book`, once for `'*'`, once per known language. `rayon` is `workRayon`. `shopConditionBits` and the cover tie-breaks (price, oldest, id) are recomputed per scope.
7. `CREATE OR REPLACE`: `binah_lock_book_keys` (keys on `workId`), `binah_refresh_book_stock` (as today, then the works), `binah_book_stock_changed` (also when `workId` or `workRayon` changed; refresh the old works too). Copy the current bodies from `20261207130000`, change only that.
8. Fill the two tables, create the triggers last.

### API, `catalog`

- `works.ts` (new): the SQL fragments, one place each: `workOf(bookId)`, `booksOfWork(bookId)`, `workHead(workId, languages)` (the printing shown: the preferred languages in order, then `createdAt`, `id`), and `sameWork(db, a, b)`, exported by `public/index.ts`.
- `book-stock-summary.ts`: every fragment reads the `Work*` tables, takes `scope`, and answers `workId`. `rowConditionBit` and the bit rules do not change.
- `search.service.ts`:
  - `ranked` stays per printing (with `b."workRayon" AS "rayon"`), then one row per work: the best `rank`, then the best `score`, then a match by the printing's own text before one by another title;
  - `matches`: the copies of **every** printing of the found works, with `workId` and the printing's `language`;
  - `bookCtes`, `pageCtes`, `pageItems`, cursor and `suggest`'s authors: `workId` in place of `bookId`; `language` is a copy's column, no longer a grouping key;
  - the language facet: one more grouping per (work, language), as `book_store` does for shops;
  - `summaryPath`: `scope = language ?? '*'` on every read; `forLanguage` from the rows whose scope is a language, under the other filters;
  - `pageItems`: title, author, slug from `workHead([filter language, lang])`; `languages` from `page_copies` (from the page's copies on the summary path);
  - `copies()` (a shop's list) keeps one item per copy, with the copy's own printing's title and slug.
- `editionCovers`, `countedCopiesOf` (`in-stock-copies.ts`): grouped by work for the search. `bookCards` also uses `editionCovers` per printing until 15-12: pass the grouping column, do not copy the function.
- `bookOffers(bookId)`: the copies of `booksOfWork(bookId)`, plus `language`. `inStockOffersOf` follows with no change.
- `books.service.ts`, `book-page.ts`: the printings of the work, the head for the locale, editions of every printing, `bookTitles` for all of them (once per language and title), the rail without any of their slugs.
- `book-resolution.ts`: the spec's table in `workOf`; `bySuggestion` compares the language when both are known; an edit whose title and author are still its printing's stays there.
- `isbn-facts.service.ts`, `correct`: the twin check only for the same language or an unknown one on either side.
- `requests/seller-requests.service.ts:233`: `sameWork` instead of an equal id.

### Contract

- `BookCardDto.languages: string[]`: languages of the counted copies, the page's first, then by code. Empty from `bookCards` until 15-12.
- `OfferDto.language: string | null`.
- `BookPageDto`: `languages: { code: string | null; copies: number }[]` (page's language first, then by code, unknown last); `addresses: { fr: string; en: string }` (slugs); `slug` is the one of the asked language; `language` is that of every offer, null when they differ, the head's when there is no offer.
- `pnpm run generate:api` after the DTOs.

### Web

- `components/catalog/languages-line.tsx` (new), used by `book-card.tsx` and the live search row (`components/search/use-live-search.ts`).
- `lib/books.ts`: `offersIn(book, language, marked)`, pure: the offers kept, shops, lowest, highest. Used by the header, the list and the phone's bar. JSON-LD keeps every offer, and gains `inLanguage`.
- `app/[locale]/(reader)/books/[slug]/page.tsx`, a new `language-choice.tsx` beside it (localised `Link`, `replace`, `scroll={false}`), `offer-row.tsx`.
- `lib/seo.ts`: `localeAlternates` takes one path or one per language.
- `lib/search.ts`: `bookHref(slug, language?)`; the results list passes the filter's language.
- Messages fr/en, and `lib/client-messages.ts` for the client segments that show the line.

### Not touched

`cart/`, `orders/`, `shelf/`, `inventory/`: they hold `listingId`. A change there is a sign something went wrong.

## Tests that will move

- Fixtures giving several books one title **and** one author now make one result. Change the fixture's author or title, never the assertion.
- `seller-listings.e2e-spec.ts` « fills blanks only: a shared work keeps its language… »: its second shop types `en` on a `fr` book. It now gets an English printing. Split the test: same language, blanks filled; other language, new printing and the French one untouched.
- `isbn-facts.e2e-spec.ts` « review P3: a correction to another work's title and author… »: keep it for the same language, add the other-language case.
- `my-books.e2e-spec.ts` (lines 585 and 627, `BOOK_SHARED`) must stay green **unchanged**.
- `summary-writes.spec.ts` covers the two new tables.

## Test Plan

- Migration: up on a database holding pairs, up/down/up, down gives back 05-06's functions (compare `pg_get_functiondef`).
- `works.e2e-spec.ts` (new): the key's table of cases, regrouping, deletion, concurrency, group and rollup equal to a recomputation written in the test from `Listing`, `Store` and `Book`.
- `search.e2e-spec.ts`: criteria 1, 2, 4, 5, 6; the equivalence suite with every third book given a second printing, sometimes in the same shop; the p95 catalogue with one book in ten in two languages.
- `books`, `seller-listings`, `my-books`, `seller-requests`, `checkout`: criteria 3, 8, 9, 12.
- Web Vitest: the line, the choice, `offersIn`, canonical and `hreflang`, messages parity.

### Commands

```bash
binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/works.e2e-spec.ts
CI=true binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/search.e2e-spec.ts -t "p95"
pnpm --filter @binah/api exec vitest run src/catalog
pnpm --filter @binah/web exec vitest run __tests__/book-page.test.tsx
pnpm run generate:api
heavy pnpm run typecheck
binah-heavy ai-flow verify --story    # once, at the end
```

## Acceptance Traceability

| # | Criterion | Proof (to write) |
|---|---|---|
| 1 | one result, shops, price, languages | `apps/api/test/search.e2e-spec.ts`, `apps/web/__tests__/search-listings.test.tsx` |
| 2 | counts and pages | `apps/api/test/search.e2e-spec.ts` |
| 3 | page, languages, choice | `apps/api/test/books.e2e-spec.ts`, `apps/web/__tests__/book-page.test.tsx` |
| 4 | a shop once | `apps/api/test/search.e2e-spec.ts`, `apps/api/test/books.e2e-spec.ts` |
| 5 | language filter, both paths | `apps/api/test/search.e2e-spec.ts` |
| 6 | never two books in one | `apps/api/test/works.e2e-spec.ts` |
| 7 | titles that change | story 15-12 |
| 8 | the exact copy | `apps/api/test/checkout.e2e-spec.ts`, `seller-listings.e2e-spec.ts`, `my-books.e2e-spec.ts` |
| 9 | old addresses, canonical | `apps/api/test/books.e2e-spec.ts`, `apps/web/__tests__/seo-metadata.test.ts` |
| 10 | browser check | `tasks.md`, `## Result` |
| 11 | group equals recomputation | `apps/api/test/works.e2e-spec.ts` |
| 12 | requests | `apps/api/test/seller-requests.e2e-spec.ts` |

## Situations for the review

1. Two shops publish the two printings at the same instant; a shop is approved while a title is corrected; a last copy is reserved while its work regroups. Same group as a recomputation, no lost update, no deadlock shown to a user.
2. A shop with both languages, under each filter and in each count. The rollup's `shopConditionBits` must be per scope, or that shop counts twice.
3. A French copy that has no ISBN, edited. Before this story it could move to the older English book.
4. A query that matches one printing only (publisher, ISBN, other title): all copies are counted, the right title shows, no false « Paru en… ».
5. Language filter with a condition or a city only the other language has: no result, and the counts beside agree.
6. A request linked to one language and answered with the other.
7. The canonical address when the printing of that language is sold out, or was deleted.
8. p95 with 10 % of works in two languages, no-word searches above all.
9. The old API code on the migrated database, and the rollback after printings were created.

## Review findings
