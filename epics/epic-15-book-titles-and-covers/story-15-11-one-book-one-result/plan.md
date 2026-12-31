# Plan — Story 15-11

## Implementation Context

- Execution mode: **`STRICT`**. Triggers on `Book`, the summaries behind every search, what a request counts as found. No money and no access rule change. TDD for the group, the rollup, the locks and the search equivalence.
- **Two checkpoints, each a commit a reviewer can read alone**: A, the database and the locks (tasks 1 to 3, nothing a reader sees); B, what readers see (tasks 4 to 11). The review of A starts while B is written.
- Two review passes in a row without P0/P1 to close (STRICT).
- Private test database: `binah-heavy` makes `binah_s1511_test` by itself, since the branch carries a migration.

## Decisions

### The design: a work key on `Book`, kept by the database

- `Book.workAuthor`: generated and stored, `public.binah_work_author(author)`: the compared author, null when it names nobody.
- `Book.workKey`: generated and stored, `public.binah_work_key(title, author)`: an md5 of the compared title and author, null when either is empty or names nobody.
- `Book.workId`: the id of the work's oldest printing (`createdAt`, then `id`); its own id when alone.
- `Book.workRayon`: the rayon of the oldest printing of the work that has one.
- Two summary tables, **`WorkStockSummary`** and **`WorkOfferSummary`**, rolled up from `BookOfferSummary` by the same refresh, with a column `scope`: `'*'` for all copies, or a language code for that language's copies.

`workId` is a pure function of the table's content: it can be recomputed at any time and compared.

### Alternatives refused

| Option | Why not |
|---|---|
| A real `Work` table above `Book` | It would hold nothing but an id, add a required foreign key to every write and fixture, rows to merge and split when a title is corrected, and orphans to clean. `workId` can become its key the day a work has facts of its own. |
| Grouping when reading only | No-word searches read one summary row per book (05-06: 66–78 ms down to 25–35 on 20 000 books). Shops cannot be added up across two rows, so each search would regroup every copy. |
| Merging the two rows into one `Book` | Loses which copy is in which language, kills an address, cannot be undone. A no-go of the epic. |
| Moving the language to `BookEdition` | The right model on paper, but it rewrites 04-01, 04-07, 15-03, 15-05 and 15-07. |

### Why `scope` rows

- A language filter needs its own shops, prices, conditions and cities. With one row per work and language, that is the same read with `"scope" = 'fr'` instead of `'*'`: `summaryPath` keeps its shape.
- The language filter's counts read the language rows; every other count reads the rows of the chosen scope.
- Measured on the spike (20 000 printings, 14 390 works on sale): grouping `'*'` for the facets took 9 to 12 ms, as `BookStockSummary` does. If a no-word search still goes over budget: first an index on `("scope")`, then one table for `'*'` and one for the languages. Never raise the budget.

### Locks (review P1-1)

**One advisory class, 506, keyed on the work.** The first plan had a second class, 1511, taken before 506. It is dropped: the key of a printing is `coalesce("workKey", "id"::text)`, known from its own row, so two shops creating the two printings at once meet on the same key, and there is no order between classes left to break.

**Triggers on `Book`, exact names.** Only one function does the whole job in one order; nothing depends on the order in which Postgres fires triggers (by name: checked, `Book_stock_summary` fires before any `Book_work_*`).

| Trigger | When | Function |
|---|---|---|
| `Book_work_default` | `BEFORE INSERT`, per row | `binah_book_work_default()`: `workId := id`, `workRayon := rayon` |
| `Book_stock_summary_insert` | `AFTER INSERT`, per statement | `binah_book_stock_changed()` |
| `Book_stock_summary` (exists, unchanged) | `AFTER UPDATE`, per statement | `binah_book_stock_changed()`, new body |
| `Book_stock_summary_delete` | `AFTER DELETE`, per statement | `binah_book_stock_changed()` |

**Order in which every transaction takes its locks**:

| # | Lock | Taken by |
|---|---|---|
| 1 | the ISBN's facts lock (15-07), the edition's row | a publish, an edit, a deletion, a correction (as today) |
| 2 | the copies' rows | an edit, a deletion, every stock write (as today) |
| 3 | the shops `FOR SHARE`, by id | the copy's trigger, `binah_lock_book_stock` (as today) |
| 4 | the works' keys, class 506, in key order | `lockWorks` (new) **before the first `Book` lock or write**, `binah_lock_book_stock`, every trigger |
| 5 | `Book` rows (`workOf`, `setOwnWork`, `removeIfOrphan`, the regroup of the siblings) | after 4 only |

- `lockWorks(tx, bookIds, typed?)` in `works.ts` calls `binah_lock_works(book_ids, title, author)`: the keys of the books left or joined and of the title typed, together, in order. Called in `resolveBook` (once `known` is decided, before `workOf`, `setOwnWork` and `fillBlanks`), in `MyListingsService.remove` (after the copy's lock) and in `IsbnFactsService.correct` (after the facts lock, before the twin check).
- The `Book` trigger **never locks a shop**: when a rayon or a language changes, it copies the new value into the rows of `BookOfferSummary` and `BookStockSummary` instead of recomputing them from the copies. That removes « shops after 506 », and a race that exists today: `binah_book_stock_changed` chooses its books before it holds their key, so a language changed while a copy's refresh is not committed could stay old in the summary.
- `binah_lock_book_keys` reads the keys again after locking, and locks what changed meanwhile.

**What cannot be ordered is retried.** Step 1 against step 4 (`removeIfOrphan` locks the edition after the key), and a title corrected while another write waits for its old key. So:

| Transaction | Retry | When it keeps losing |
|---|---|---|
| `SellerListingsService.create`, `DraftsService.publish` | `retriedOnRace`, 3 runs (today) | 409 `REFERENCE_DECIDED` |
| `MyListingsService.write` (edit, publish, withdraw) | `lostARace` once over `onceMoreIfCrossed` (today) | 409 `REFERENCE_DECIDED` |
| `MyListingsService.remove` | **new**: `onceMoreIfCrossed(…, referenceDecided)` | 409 `REFERENCE_DECIDED` |
| `IsbnFactsService.correct` | **new**: `onceMoreIfCrossed(…, referenceDecided)` | 409 `REFERENCE_DECIDED` |
| stock holds, orders, shop approval and suspension, moderation | as today; none locks a `Book` row or a key out of order | as today |
| `title-links` job, covers | write no `Book` | |

**Proof** (30/12/2026, throwaway database `binah_s1511_spike`, the 72 migrations then a prototype of this one, invented rows, 12 clients for 15 s on 16 titles: create, move, correct, hold, suspend, random pauses):

| | transactions done | deadlocks |
|---|---|---|
| without `lockWorks` | 306 | 23 (7 %) |
| with it | 1 792, then 1 457 | 3 and 4 (0.2 to 0.3 %) |

The group and both work tables equalled their recomputation after every run. Two sessions crossing « language corrected on B then A » and « stock changed on A then B » deadlocked without `lockWorks`, and went through with it (one try each). The remaining 0.2 % is why the retries stay.

### Other database rules

- A regroup refreshes the old works and the new ones.
- `workId` of the two work tables references `Book("id")` with `ON DELETE CASCADE`, as `BookStockSummary` does: a truncation in a test leaves no stale row. When the head is deleted, the cascade empties its rows and `Book_stock_summary_delete` writes them under the new head (checked on the spike).
- The old tables stay: `BookOfferSummary` is what the rollup reads (the in-stock rule stays written once in SQL), and `BookStockSummary` says whether one printing is on sale (15-03's links).
- **The stored columns do not follow a change of their function.** A migration that changes `binah_work_author` or `binah_work_key` (15-12, a word added to the list) drops and adds the generated columns again, then regroups and refreshes everything. Written in the migration's header.
- Everything is additive: the API of `develop` runs unchanged on the migrated database.
- **Rollback**: `prisma/rollbacks/20261230120000_one_book_one_result.down.sql` drops the new triggers, functions, tables and columns, and puts back 05-06's function bodies. Lossless: derived data only.

### What makes a link sure

- **This story**: same compared title and same compared author. Nothing else.
- **15-12** (decided here so nobody decides it again): a `BookTitleAlias` that names another printing (`linkedBookId`), not removed, whose title is still that printing's and whose authors compare equal, **and** either
  - an open source wrote it (`OPEN_LIBRARY`, `WIKIDATA`, `BNF`), or
  - two different shops vouched for it, counted over both directions of the link in `BookTitleAliasVoucher` (kept for good, so a work does not split when a shop withdraws its copy).
- One shop alone never groups two titles. 15-03 gives such a link full weight in search, a known risk; here the harm would be worse.

### Findings of the SPEC review, settled

| Finding | Decision | Where |
|---|---|---|
| P1-1 lock order | Accepted, solved otherwise than proposed: one class, one trigger function, `lockWorks` first, retries on « Corriger » **and** « Supprimer » (also a plain transaction, not named by the review). Renaming the triggers is not needed. | « Locks »; criteria 11, 13 |
| P1-2 how resolution finds the title | Accepted: by `workKey`; null, by exact normalised title and author; the language table in both cases | 15-13, criteria 1 and 2 |
| P1-3 a mislabelled copy | Accepted: the copy moves; `BOOK_SHARED` stays for the rayon, and for the language of a printing named by its ISBN | 15-13, criterion 3 |
| P2-1 deleting a printing is visible | Accepted, bounded: kept while another printing of the work has a copy or is the catalogue's, so no empty work stays for ever | 15-13, criterion 4 |
| P2-2 studio and publish disagree | Accepted | criterion 12, task 9 |
| P2-3 other titles | Accepted; the tombstone also holds for every printing, or the next seller brings the title back | criterion 15, task 8 |
| P2-4 author rows | Accepted, on a stored column: `binah_work_author` costs about 0.18 ms a call, too much for thousands of rows in a live search | criterion 2, task 7 |
| P2-5 back button | Accepted: `replace` stays, the promise goes | 15-13, « Book page » |
| P2-6 `slug` | Accepted: of the page's locale, never of `?language=` | « Contract » |
| P3 plural for screen readers | Accepted | 15-13, UX |
| P3 a slug like `deep-work-2` becomes canonical | Kept as it is: an address is not a title, and a nicer one would break shared links | spec, « Addresses » |
| P3 home and rail per printing | Kept until 15-12, said in the spec | spec, « Known limits » |
| P3 card title and page title under a filter | Kept: with 15-12, a reader filtering « Anglais » must see « Houseboy » | spec, « Known limits » |
| P3 header picture | Unchanged, said | spec, « Book page » |
| P3 no foreign key on `workId` | Accepted | « Other database rules » |
| P3 the « names nobody » list | Accepted, with a few more | spec, first section |
| P3 stored keys do not recompute | Accepted | « Other database rules », 15-12 in the index |
| Choice 3: « et », « and », « & » | Accepted | criterion 6 |
| Choice 4: split 11a (database, sellers, requests) then 11b (search, page) | **Split accepted, cut refused**: 11a alone would create French printings while the search still shows one result per printing, so more duplicates, and the owner's request would wait for the second half. | below |

### The split

| Story | Holds | Safe alone because |
|---|---|---|
| **15-11** | group, summaries, locks; search, live search, language filter; the page lists every copy with its language; addresses; other titles; requests | sellers' writes are as today; a new duplicate printing is grouped at once |
| **15-13** | which printing a copy joins, correcting a language, an emptied printing kept, « Fiche à corriger », the choice of language on the page | it only makes printings that 15-11 already groups |
| **15-12** | titles that change with the language, home, rail, « Pour vous », sitemap | after both |

Requests are here, not with the sellers: the live search now offers one printing per work, so a request on « Deep Work » from `/fr` always names the French one, and a shop's English copy would stop answering it.

### Assumptions (owner absent)

- Assumption (owner absent): criterion 1's « 3 shops » is read as « 3 copies »: the dev data has 2 shops, and criterion 4 is the rule. **To tell the owner.**
- Assumption (owner absent): the languages line shows only from two languages.
- Assumption (owner absent): old addresses answer in place with a canonical, no redirect: shared links keep `?listing=`.
- Assumption (owner absent): any language answers a request. The reader picks a book in the live search and has no way to name a language.
- Assumption (owner absent): « collectif », « anonyme » and the like never group; « et », « and » and « & » between authors do not count.
- Assumption (owner absent): order 15-11, 15-13, 15-12, then 15-04 last.
- Assumption (owner absent), while coding: in the live search the languages have their own line under the author, since the author line is cut at 390 px.
- Assumption (owner absent), while coding: « Retirer ce titre » removes that title, in that language, from every printing; one journal line, the other printings' rows listed in `otherPrintingsRemoved`. The same title in another language stays.
- Assumption (owner absent), while coding: for a « Collectif » book the studio compares title and author exactly, as before. Since the final review it also warns when the publish would put the copy on another book (`bookJoined`: the ISBN's edition, the suggestion left unchanged, else the oldest exact title and author), so a same-titled « Collectif » printing in another language is warned about.

## Targets

### Migration `20261230120000_one_book_one_result`

(Later than 08-02's and 13-03's `20261230000000_*`. Rename if a later one lands first.) One transaction (`BEGIN; … COMMIT;`).

Its first statements lock `Listing` (EXCLUSIVE), `Store` (SHARE ROW EXCLUSIVE) and `Book` (ACCESS EXCLUSIVE), so no write runs across it (final review). The rollback does the same, `Store` ACCESS EXCLUSIVE. Deploy note: `tasks.md`, « Human to-do ».

1. `binah_work_author(author)` and `binah_work_key(title, author)`: SQL, `IMMUTABLE PARALLEL SAFE`, `SET search_path = pg_catalog, public`, qualified names.
   - author: `regexp_split_to_table(public.binah_normalise(author), '[[:space:].,;/&-]+')`, empty words and `et`, `and` dropped, joined in `COLLATE "C"` order; null when empty or in the list. The list is compared in the **sorted** form: `authors various`, `auteur inconnu`, `collectif ouvrage`, `auteurs divers`, `auteurs plusieurs`, `author unknown`, `a n` (for « n/a »), `na`; but `collectif d'auteurs` (« d'auteurs » is one word).
   - title: `nullif(btrim(regexp_replace(public.binah_normalise(title), '\s+', ' ', 'g')), '')`.
   - key: `md5(title || chr(31) || public.binah_work_author(author))`: null when either is.
   - No `[:alnum:]`: with a C locale it drops non-Latin letters.
2. `Book`: `workAuthor`, `workKey` (generated, stored), `workId uuid`, `workRayon "Rayon"`, indexes on `workKey` and `workId`. Backfill in one set-based `UPDATE`, then `CHECK ("workId" IS NOT NULL)`. In `schema.prisma` the four are optional and `@ignore`, as `searchText`. Raw SQL leaves `updatedAt` alone: the sitemap's dates do not move.
3. `WorkOfferSummary`: `workId`, `scope`, `storeId`, `condition`, `city`, `rayon`, `shopConditionBits`, `minPriceXaf`, `maxPriceXaf`, `newestAt`, `coverListingId`, `coverCreatedAt`; key `(workId, scope, storeId, condition)`; index on `storeId`; cascades on `workId` and `storeId`.
   `WorkStockSummary`: the columns of `BookStockSummary` with `workId`, `scope` for `bookId`, `language`; key `(workId, scope)`; cascade on `workId`.
   `scope`: `CHECK ("scope" = '*' OR "scope" ~ '^[a-z]{2}$')`.
4. `binah_lock_work_keys(keys text[])`: skips nulls, takes `pg_advisory_xact_lock(506, hashtext(key) & 1023)` in lock-key order.
   `binah_lock_works(book_ids uuid[], title text, author text)`: the books' keys and `coalesce(binah_work_key(title, author), binah_normalise(title) || chr(31) || binah_normalise(author))`, in one call of the function above. Title and author may be null.
   `binah_lock_book_keys` (`CREATE OR REPLACE`): in a loop, the lock keys of the books not held yet, compared as **integers** (at most 1 024: comparing 20 000 texts is quadratic); ends when none is missing.
5. `binah_refresh_work_stock(work_ids uuid[])`: delete then insert from `BookOfferSummary` joined to `Book`, once for `'*'`, once per known language. `rayon` is `workRayon`. `shopConditionBits` and the cover tie-breaks (price, oldest, id) are recomputed per scope. Joins from `unnest`, never `= ANY`.
   `binah_refresh_book_stock` (`CREATE OR REPLACE`): today's body, then `binah_refresh_work_stock` of the books' works.
6. `binah_regroup_books(keys text[], lone uuid[]) returns uuid[]`: sets `workId` and `workRayon` of every printing of those keys where they differ (`lone`: printings whose key became null, alone again), and returns the works left and joined.
7. `binah_book_stock_changed` (`CREATE OR REPLACE`), in this order:
   1. insert: the new `workKey`s. Delete: the old `workKey`s and `workId`s. Update: only the rows whose (`workKey`, `rayon`, `language`) changed; their old and new keys, old works, those whose new key is null, those whose rayon or language changed. None: return. (The regroup's own `UPDATE` changes none of the three, so it does not loop.)
   2. `binah_lock_work_keys` of all those keys and of the lone ids;
   3. `binah_regroup_books`;
   4. the new rayon and language copied into `BookOfferSummary` and `BookStockSummary` where they differ (no read of `Listing` or `Store`);
   5. `binah_refresh_work_stock` of the old works, the works regrouped, and the works of the rows changed.
8. Fill the two tables, create the triggers last.

### API, `catalog`

- `works.ts` (new): the SQL fragments, one place each: `workOfBook(bookId)`, `booksOfWork(bookId)`, `workHead(workId, languages)` (the printing shown: the preferred languages in order, then `createdAt`, `id`); `sameWork(db, a, b)`, `isWork(db, bookId, title, author)` (by `workKey`, or by exact normalised title and author when it is null), exported by `public/index.ts`; `lockWorks`.
- `book-resolution.ts`, `isbn-facts.service.ts`, `my-listings.service.ts`: `lockWorks` and the two retries (table above). No other change here.
- `book-stock-summary.ts`: every fragment reads the `Work*` tables, takes `scope`, and answers `workId`. `rowConditionBit` and the bit rules do not change.
- `search.service.ts`:
  - (the statement's shape since 31/12: « Speed, measured ») `ranked` stays per printing (with `b."workRayon" AS "rayon"`), then one row per work: the best `rank`, then the best `score`, then a match by the printing's own text before one by another title;
  - `matches`: the copies of **every** printing of the found works, with `workId` and the printing's `language`;
  - `bookCtes`, `pageCtes`, `pageItems`, cursor and `suggest`'s authors: `workId` in place of `bookId`; `language` is a copy's column, no longer a grouping key;
  - `suggest`'s authors: grouped by `coalesce(b."workAuthor", b."searchAuthor")`, the spelling of the oldest printing, `count(DISTINCT workId)`;
  - the language facet: one more grouping per (work, language), as `book_store` does for shops;
  - `summaryPath`: `scope = language ?? '*'` on every read; `forLanguage` from the rows whose scope is a language, under the other filters;
  - `pageItems`: title, author, slug from `workHead([filter language, lang])`; `languages` from `page_copies` (from the page's copies on the summary path);
  - `copies()` (a shop's list) keeps one item per copy, with the copy's own printing's title and slug.
- `editionCovers`, `countedCopiesOf` (`in-stock-copies.ts`): grouped by work for the search. `bookCards` also uses `editionCovers` per printing until 15-12: pass the grouping column, do not copy the function.
- `bookOffers(bookId)`: the copies of `booksOfWork(bookId)`, plus `language`. `inStockOffersOf` (requests, sweeps, « Mes demandes ») follows with no change.
- `books.service.ts`, `book-page.ts`: the printings of the work, the head for the locale, editions of every printing, the rail without any of their slugs.
- `title-aliases.ts`: `bookTitles` over the work's printings (once per language and title; not the head's title, not a link inside the work); `removeAlias` on every printing's alias of that language and title, and their reverses, one journal line; `tombstoned` and `nearTombstone` over the printings of the work.
- `requests/seller-requests.service.ts`: line 233 `sameWork`; `describeForDraft` `isWork` (lines 291-298). A request with no book keeps its title comparison.

### Contract

- `BookCardDto.languages: string[]`: languages of the counted copies, the page's first, then by code. Empty from `bookCards` until 15-12.
- `OfferDto.language: string | null`.
- `BookPageDto`: `addresses: { fr: string; en: string }` (slugs); `slug` is the one of the **page's locale**, never of `?language=`; `language` is that of every offer, null when they differ, the head's when there is no offer.
- `pnpm run generate:api` after the DTOs.

### Web

- `components/catalog/languages-line.tsx` (new), used by `book-card.tsx` and the live search row (`components/search/use-live-search.ts`).
- `app/[locale]/(reader)/books/[slug]/page.tsx`, `offer-row.tsx`: the language on the rows and in « L'exemplaire », « Dernier exemplaire » per shop and language (`page.tsx:292`).
- `lib/seo.ts`: `localeAlternates` takes one path or one per language. JSON-LD unchanged, on the canonical address.
- Messages fr/en, and `lib/client-messages.ts` for the client segments that show the line.

### Not touched

`cart/`, `orders/`, `shelf/`, `inventory/`: they hold `listingId`. A change there is a sign something went wrong.

## Tests that will move

- Fixtures giving several books one title **and** one author now make one result. Change the fixture's author or title, never the assertion.
- `test/fixtures/stock-summary.ts`: recomputes the work tables too. `summary-writes.spec.ts`: covers them.
- `book-stock-summary.e2e-spec.ts` stays green **unchanged**, « a title is no column of the summary: nothing refreshed » included (it reads the two old tables). « a book's rayon and language follow the book » still passes, by copy instead of recomputation.
- `my-books`, `seller-listings` and `isbn-facts` e2e: unchanged here; 15-13 changes some.
- `migrations/no-reference-moderation.e2e-spec.ts`: its exact list of the indexes of `Book` gains the three this migration creates.
- `search.e2e-spec.ts`, « rayon alone »: `total` counts works, not books, since one book is one result. Only `CI=true` shows it (the p95 books have second printings).
- `works.e2e-spec.ts`, « opposite carts »: a 60 s budget for its twenty checked rounds, which the story added; assertions unchanged.

## Test Plan

- Migration: up on a database holding pairs, up/down/up, down gives back 05-06's functions (compare `pg_get_functiondef`).
- `works.e2e-spec.ts` (new): the key's table of cases, regrouping, deletion, concurrency, group and rollup equal to a recomputation written in the test from `Listing`, `Store` and `Book`.
- Deadlocks, two kinds: (a) twenty rounds of criterion 13's five calls in `Promise.all`; (b) a second connection holding the key (`SELECT public.binah_lock_works(…)`) and waiting for a row the call holds, so that Postgres breaks the cycle: « Corriger » then « Supprimer » succeed on their second run. Postgres cancels the session that detects the cycle first: `SET deadlock_timeout = '10s'` in the test's own session makes it the API's.
- `search.e2e-spec.ts`: criteria 1, 2, 4, 5, 6, 14; the equivalence suite with every third book given a second printing, sometimes in the same shop.
- `books`, `title-aliases`, `seller-requests`, `checkout`: criteria 3, 8, 9, 12, 15.
- Web Vitest: the line, the rows, canonical and `hreflang`, messages parity.

### Speed, measured (criterion 14)

- The p95 test is the proof: 20 000 books, 20 runs a line, budget 100 ms. One book in ten becomes the second printing of the one before it (same title and author, other language, half of them in the same shop).
- New lines: `languageAlone` (`language: 'en'`, no words), `languageInCity` (`en`, Yaoundé, condition), `wordsInLanguage` (« de », `en`).
- Run it on `develop` first, then on the branch, in the same hour. Write both rows of numbers in `tasks.md`, `## Result`. A line over 100 ms fails. A line more than 20 ms above `develop`'s is explained there, with its `EXPLAIN (ANALYZE, BUFFERS)`.
- Building the fixture gets slower (spike: 20 000 `Book` rows 8 s, 30 000 copies 5 to 10 s, under load): the test's own limit is 180 s; write how long it took.

**After CI went red (31/12, `oneOrTwoLetters` 100.7 against 73 on `develop`).** `EXPLAIN (ANALYZE, BUFFERS)` of `develop`'s statement, the branch's and the corrected one, on the p95 fixture, same session, in turn. « de »: 46, 62, then 47 ms of execution. The extra time was not the grouping by work itself:

| Cause | Cost, « de » and « a » | Change |
|---|---|---|
| The printings of the works found joined to a hash of the whole of `Book` (20 000 rows) for about 1 000 works | 6 to 9 ms | a `LATERAL … OFFSET 0`: one probe of `Book_workId_idx` per work |
| Works of one printing copied through a second list (`found`) only to be read again | 2 to 4 ms | they are read from `scored`; only the works of several printings (`best`) are chosen; `found` is read for the page's cards only |
| `random_page_cost` at 4: a search of 90 copies read and hashed the whole of `Listing`; the live search's authors, the whole of `Book` | « gah » 11 ms down to 4.5; live search 10 ms | `random_page_cost = 1.1` for the transaction of a search with a query, beside `jit` and `work_mem`; without a query, the plans are kept |
| `standsApart` (15-03) hashed every edition twice as soon as one title found had a link (on `develop` too) | about 7 ms | `OFFSET 0` in its first `EXISTS`: one probe per link |
| The live search grouped the copies twice, once for the total and once for the page (on `develop` too) | 3 ms | `book_rows` `MATERIALIZED` |
| Per copy: a cast to text for the condition's bit, and `editionId`, which nothing read | about 1 ms each | the enum compared as it is; the column left out |

- Query only: **no index, no column, the migration unchanged.**
- Why the answers cannot differ: the same rows and the same order of choice, reached another way. `OFFSET 0`, `MATERIALIZED` and a cost setting only change the plan; a work outside `several` has one printing, whose id is the work's.
- Tried and left out: the languages of the works of one printing counted from `book_rows` (no gain measured).
- Limit: `random_page_cost = 1.1` supposes the searched tables are in memory, or on an SSD.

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
| 2 | counts, pages, author rows | `apps/api/test/search.e2e-spec.ts` |
| 3 | every copy and its language | `apps/api/test/books.e2e-spec.ts`, `apps/web/__tests__/book-page.test.tsx` |
| 4 | a shop once | `apps/api/test/search.e2e-spec.ts`, `apps/api/test/books.e2e-spec.ts` |
| 5 | language filter, both paths | `apps/api/test/search.e2e-spec.ts` |
| 6 | never two books in one | `apps/api/test/works.e2e-spec.ts` |
| 7 | titles that change | story 15-12 |
| 8 | the exact copy | `apps/api/test/checkout.e2e-spec.ts` |
| 9 | old addresses, canonical | `apps/api/test/books.e2e-spec.ts`, `apps/web/__tests__/seo-metadata.test.ts` |
| 10 | browser check | `tasks.md`, `## Result` |
| 11 | group equals recomputation | `apps/api/test/works.e2e-spec.ts` |
| 12 | requests | `apps/api/test/seller-requests.e2e-spec.ts` |
| 13 | writes that cross | `apps/api/test/works.e2e-spec.ts` |
| 14 | speed | `apps/api/test/search.e2e-spec.ts` (p95), numbers in `tasks.md` |
| 15 | other titles | `apps/api/test/title-aliases.e2e-spec.ts` |

## Situations for the review

Checkpoint A:
1. Two shops publish the two printings at the same instant; a shop is approved while a title is corrected; a last copy is held while its work regroups. Same group as a recomputation, no lost update, no 500.
2. Every write of a `Book` row goes through `lockWorks` first; no trigger of `Book` locks a shop.
3. The rollup's `shopConditionBits` is per scope, or a shop with both languages counts twice.
4. The old API code on the migrated database; the rollback.

Checkpoint B:
5. A shop with both languages, under each filter and in each count.
6. A query that matches one printing only (publisher, ISBN, other title): all copies are counted, the right title shows, no false « Paru en… ».
7. Language filter with a condition or a city only the other language has: no result, and the counts beside agree.
8. A request linked to one language and answered with the other; the studio's warning agrees.
9. The canonical address when the printing of that language is sold out, or was deleted.
10. An other title removed, then typed again on the other printing.

## Review findings

### Final review, 31/12 — PASS (Opus: concurrency, migration, tests)

- [x] P2 migrations/20261230120000_one_book_one_result/migration.sql:29 — no lock after `BEGIN`: a stock write under way during the migration leaves wrong `Work*` summaries (reproduced) — fix: `LOCK TABLE "Book", "Store", "Listing" IN SHARE ROW EXCLUSIVE MODE;` right after `BEGIN`; same in the rollback script; a test of the race.
  - Done: table locks after `BEGIN`, in the migration and the rollback. `Listing` first and in EXCLUSIVE mode rather than SHARE ROW EXCLUSIVE (a hold that had locked its copy deadlocked otherwise), `Book` ACCESS EXCLUSIVE, `Store` ACCESS EXCLUSIVE in the rollback. One transaction: a deadlock cancels it whole. Three tests in `test/migrations/one-book-one-result.e2e-spec.ts`.
- [x] P2 my-listings.service.ts:340, book-resolution.ts:369, isbn-facts.service.ts:387 — removing `lockWorks` keeps the tests green — fix: one deterministic test per path: a second session holds the work's key, the write starts, it waits on class 506 and holds no `Book` row lock (`FOR UPDATE NOWAIT` succeeds).
  - Done: one test per path (`my-books`, `works`, `isbn-facts` e2e), waiting on `pg_locks`; each failed with its `lockWorks` removed.
- [x] P2 books/[slug]/page.tsx:275, 287, 295 — same button names for two languages of one shop at one price — fix: when `mixed`, the language in the three labels, fr and en, with a test.
  - Done: the language follows the condition in every button name that names the copy (also the photo's and « L'exemplaire »), only when the offers' languages differ.
- [x] P3 seller-requests.service.ts:296, works.ts `isWork` — « Collectif »: no warning and no answer when the copy joins another printing — fix: warn when the copy would not join the requested printing.
  - Done: the studio also asks which book the publish would join (`bookJoined`, `book-resolution.ts`: ISBN, suggestion, oldest title and author) and warns when it is another work. No product decision.
- [x] P3 title-aliases.ts `tombstoned` — cross-printing removal untested — fix: title on the French printing only, removed, typed again on the English one.
  - Done: test in `title-aliases.e2e-spec.ts`, by an open source and by a seller.
- [x] P3 title-aliases.ts:415 — the studio suggests a title removed on a sibling printing — fix: use the work's printings.
  - Done: the suggestions read the removed titles of every printing.
- [x] P3 search.service.ts:1026 — « Paru en… » over several printings untested — fix: a case where one printing only matches by its own text.
  - Done: a publisher match on the printing not shown, in `search.e2e-spec.ts`.
- [x] P3 isbn-facts.service.ts:400 — correcting to another printing's exact title and author answers 409 — fix: known limit, deferred to 15-13.
  - Done: known limit in `spec.md`, deferred to 15-13, no code.
- [x] P3 the migration blocks reads of `Book` (about 12 s for 20 000 printings) — fix: note it for the deploy.
  - Done: deploy note in `tasks.md`, « Human to-do ».
- [x] P3 stock-holds.e2e-spec.ts:254 counts overdue holds of the whole database — fix: only the test's own copy.
  - Done: asserts on the test's own copy (its stock and no release line).


### Fix review — PASS (Opus)

Read `898c1b0c..cc44a673`: five P3, no P1 or P2. The four fixes below and the merges of 08-02 and `develop` were not reviewed again.

- [x] P3 drafts.service.ts `requestOf` — the draft was compared as typed, the publish tidies it: a publisher with a trailing space gave a false « un autre livre ».
  - Done: title, author and publisher are tidied the same way (blank is none); one test in `seller-requests.e2e-spec.ts`, seen failing first.
- [x] P3 test/migrations/one-book-one-result.e2e-spec.ts — no test protected the lock order `Listing` before `Book`.
  - Done: a writer that only locks its copy first (the cart hold's order); seen failing with « deadlock detected » when `Book` is locked first.
- [x] P3 migration.sql, rollback header, `tasks.md` — other transactions can cancel the migration: one that only read `Book` and then locks its copy, a shop suspension under way; the rollback more easily (shop `FOR SHARE`, then the copy).
  - Done: comments only, no SQL change: the cancellation was clean and a second run succeeded each time (the reviewer's runs), so « run it again ».
- [x] P3 test/fixtures/forced-deadlock.ts `waiter` — 5 s, less than the migration tests.
  - Done: 10 s; it only waits for the lock to be reached.
- [x] P3 `oldestWork` scans `Book` (about 3 ms for 20 000 books, the reviewer's measure) on a draft that answers a catalogue request.
  - Accepted, not fixed: an index later if the catalogue grows.
