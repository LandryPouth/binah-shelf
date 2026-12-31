# Plan — Story 15-12

## Implementation Context

- Execution mode: **`STRICT`**. Risk: **high**. Triggers behind every search, the key of the lock every stock write takes, and a wrong pair shows the wrong book to a buyer. No money, no new access rule, no personal data. TDD for the pairs, the undo, the locks and the search equivalence.
- Starts from the branch of 15-13 (itself on 15-11, review fixes included). Read the final code, not this plan's memory of it.
- **Two checkpoints**, each reviewable alone: A, the database and the writes (tasks 1 to 4); B, what readers see (tasks 5 to 9). The review of A starts while B is written.
- Two review passes in a row without P0/P1 to close (STRICT).
- Private test database: `binah-heavy` makes it by itself, since the branch carries a migration.

## Decisions

### The design

- `Book.workId` keeps its meaning: the id of the work's oldest printing. A work is now the printings of one `workKey`, **or of the two `workKey`s of a pair**. The summaries, the search, the page, the canonical addresses and the requests read `workId`, so they follow.
- A pair is **never stored**: one SQL function computes it from `Book`, `BookTitleAlias` and `BookTitleAliasVoucher`. `workId` stays a pure function of the tables' content, recomputed and compared at will.
- A pair is one French and one English title of one compared author, each with one partner at most. So there is no chain to follow and no graph: removing one link always separates exactly two titles.
- The lock is keyed on the **compared author** instead of the title and author.

### Alternatives refused

| Option | Why not |
|---|---|
| Joining every title linked to one another, in any language | One wrong link would chain two real books through a third title, and undoing it asks which side leaves. The site has two languages: a pair keeps the promise. |
| A table of pairs, or a « same book » flag set by the app | A second truth to keep up to date at each correction, deletion and removal. |
| Joining at read time, in the search | Every search would read the links and regroup shops across two rows. The no-word searches have no room for it. |
| Trusting `linkedBookId` alone | It is set when a link or a book is created, not when a language is filled or a title corrected later: the group would depend on the order of the writes. It keeps its 15-03 role (weight, page link). |
| Open sources only | Safest, but the owner's own example would never join: Open Library and Wikidata do not have it (spec, « What the real data gives »). |
| One shop's link, when the other book is another shop's (15-03's full weight) | One seller's mistake would sell one book under another's title. |
| Undoing by a new page or route | « Retirer ce titre » is already where the owner sees the mistake. |

### Which titles are paired

`public.binah_title_pairs(authors text[])` answers `(keyFr, keyEn)`. For the books of those compared authors:

1. **Candidates**: each alias not removed of a printing `b` with `b."workKey"` not null, `b."language"` and `a."language"` being `fr` and `en` in either order, and a printing that has `workKey = binah_work_key(a."title", b."author")` **and** the alias's language. Both keys differ.
2. **Evidence**, grouped by `(keyFr, keyEn)` over both directions: `open` = an alias from `OPEN_LIBRARY`, `WIKIDATA` or `BNF`; `shops` = distinct `BookTitleAliasVoucher."storeId"`. Kept when `open OR shops >= 2`.
3. **Refused**: a removed alias, of any language, on a printing of one key names the other key; or both titles have digits and their digit groups, in order, differ (`regexp_replace(title, '[^0-9]+', ' ', 'g')`, trimmed).
4. **One partner each**: a loop in the order `open` first, then a `TRANSLATION` before a `VARIANT`, then the oldest `createdAt`, then `id`; a pair is taken when neither key has a partner.

- Vouchers count, not claims: a book does not split when a copy leaves. Only an approved shop can write one (`ownApprovedShop`, on every route that reaches `setCopyOtherTitle`). A shop suspended later still counts: the owner removes the title if it was wrong.
- `releaseClaims` keeps a `SELLER` alias that two shops ever vouched for, or that names the other title of its own work (one shop on each side: one voucher per alias): it is what holds the pair. It keeps no weight of its own in the search (15-03's rule), and needs none: the other printing is in the work.
- `binah_work_key` costs about 0.2 ms and runs only for the aliases that can count (open source, removed, or with a voucher): a few per author.

### Locks

**Class 506, keyed on the compared author.** The key of a printing is `coalesce("workAuthor", "id"::text)`. Both titles of a pair have one compared author, so one key covers a work whatever the links do: no list of keys to discover, no loop when a link appears meanwhile. `workAuthor` is null for an author that names nobody: alone, on its id, as today.

- Cost: two stock writes on two books of one author now queue, for the few milliseconds of a transaction. The keys are already folded onto 1 024 values, so unrelated books queue today too.
- 15-11's order stands. One row is added:

| # | Lock | Taken by |
|---|---|---|
| 1 to 5 | as 15-11's plan | unchanged, 4 being the author's key |
| 6 | rows of `BookTitleAlias` and its vouchers | after 4 only: `setCopyOtherTitle`, `removeAlias` and the title job call `lockWorks` first |

- The title job takes the edition's row (1), then `lockWorks` (4), as a publish does. `removeAlias` reads the alias, locks its book's work, then reads the alias again `FOR UPDATE`.
- The withdrawal releases its claims after its stock write, which already holds the key (today's order).
- What crosses anyway is run again by the retries of 15-11. The admin's removal gains `onceMoreIfCrossed(…, referenceDecided)`; the job already sets an edition aside and tries again.
- Two sessions, one writing the link and one creating the other printing: the second waits for the author's key, then reads what the first committed. Whichever comes first, the pair is found.

### Triggers

| Trigger | When | What |
|---|---|---|
| `Book_stock_summary*` (exist) | every write of a book | `binah_book_stock_changed()`, new body: old and new **authors** locked, then regrouped |
| `BookTitleAlias_pairs_insert`, `_update`, `_delete` | `AFTER`, per statement, transition tables | only the rows of an open source or removed, and in an update only when `source`, `removedAt`, `title`, `language` or `bookId` changed |
| `BookTitleAliasVoucher_pairs_insert`, `_delete` | `AFTER`, per statement | the vouchers' authors |

- All end in one function, `binah_regroup_authors(authors text[], lone uuid[])`: lock the authors, compute their pairs, set `workId` and `workRayon` where they differ, answer the works left and joined; the caller refreshes those with `binah_refresh_work_stock`.
- It regroups every printing of the author: simplest, and right after an undo. Dev data: six books at most by one author.
- An alias deleted with its book by the cascade finds no book to read: it does nothing, the book's own trigger regroups the author.
- A seller's first link (a `SELLER` alias, one voucher) regroups its author and changes nothing.
- Authors are joined from `unnest`, never `= ANY` (15-11's lesson on large batches).

### The migration on a live database

- **No column is added or computed again** (`binah_work_author` and `binah_work_key` do not change), so no table is rewritten and **readers are never blocked**. 15-11's migration blocks them about 12 s for 20 000 books; this one does not.
- `SET LOCAL lock_timeout = '5s'`, then `LOCK TABLE "Book", "Store", "Listing", "BookTitleAlias", "BookTitleAliasVoucher" IN SHARE ROW EXCLUSIVE MODE` right after `BEGIN`: writers wait until the end, and none that locked under the old key is still running when the key changes. A long transaction in the way makes the migration fail cleanly after 5 s: `prisma migrate resolve --rolled-back`, then deploy again.
- The code of 15-13 runs unchanged on the migrated database: it groups by `workId` already; only the new words are missing.
- **Rollback**: the triggers and functions go, 15-11's bodies come back, the authors that had a pair are regrouped with them and refreshed. Lossless: derived data only. The editions queued stay queued.

### The words a reader needs

- **Why this result** (criterion 2). 15-11 compares an alias with the printings' own text. Here « houseboy » matches the English printing by its own title, so no line would show. The rule becomes: the page's works are read once more in `scored` (at most 25 works, already materialised, works of several printings only); when a printing with another `workKey` than the shown one, or an alias, has a better tier than every printing with the shown key, its title and language are the line.
- **The title's language** on the card (`titleLanguage`): the web shows the languages line from two languages, or when the only one is not the title's.
- **The copy's own title** on the page (`OfferDto.title`): null when it is the page's. It is also what the cart and the order write, since both read the copy's printing.

### Speed (criterion 13)

15-11's worst line is 96 ms on a busy machine, so nothing is added where the time goes:

- No new table, join or condition in `ranked`, `matches`, the facets, the counts or the no-word path. Pairs are paid at write time.
- A pair is one work instead of two: one row less in each summary.
- The only new read is the line above: page works of several printings, by a scan of `scored` that is already in memory.
- Works of several printings go through the slower branch of `found`; pairs add to them.
- Proof: three runs of the p95 test on the starting commit and three on the branch, in the same hour, medians compared. The fixture gains 400 pairs (the book after each open-source alias, `i % 50 = 0`, takes the alias's title, the same author and the other language) and the line `pairedTitle` (an English title, `lang: 'fr'`). Its `linkedBookId` rows stay as they are.
- A line over 100 ms fails. A line more than 5 ms above its start: `EXPLAIN (ANALYZE, BUFFERS)` in `## Result`, and first cut the « why » read down to works whose two keys differ. The budget is never raised.

### The split

| Story | Holds | Mode |
|---|---|---|
| **15-12** | the pairs, the undo; search, live search, page, addresses, requests (card, criterion 1) | `STRICT` |
| **15-14** | home, idle search shelves, « Du même rayon », « Pour vous », « Demandes », sitemap, the cover in the title's language (card, criterion 2) | `STANDARD`, after 15-12 |
| **15-15** | the copy's language in the cart, the kept books and the order (card, criterion 3) | `STANDARD`, any time after 15-11 |

One review could not hold the three: a lock key and triggers, five read-only surfaces, and a column on the order. 15-12 is safe alone: the home and the shelves show two cards for a pair, as they do today for « Deep Work ». 15-15 depends on neither and is worth doing early: each order placed before it has no language for good.

Decided for them, so nobody decides it again:

- **15-14**
  - `bookCards` reads `WorkStockSummary` (`scope = '*'`) and `workHead`, the row and the title the search uses: the same price and shops as the page.
  - « Nouveautés » are dated by the work's newest copy. The idle shelves count distinct buyers over the work, and date it by its **first** copy: a first French copy does not make an old book new.
  - « Pour vous » excludes works, not printings; the week's list held per reader keeps its printing ids and is compared by work. Authors by `workAuthor`.
  - The home's example is a copy: it keeps its own title.
  - Sitemap: canonical addresses only, dated by the whole work.
  - The card's picture: the cheapest copy that has a cover in the title's language, else today's rule. One place for all surfaces, the search included; measured by the p95 test.
- **15-15**
  - `CopyFact` and `ListingCopyDto` gain `language`, the copy's printing's. The cart and the kept books read it live.
  - `OrderItem.language`, nullable, frozen when the order is placed.
  - **Past orders are not filled in**: a copy's language may have been corrected since, and an order is a record. Without a language, nothing is written.
  - Always shown, in one language too. Shown to the seller on the parcel, so the right copy leaves the shop.

### Assumptions

- Assumption (unconfirmed): two different shops are enough to join two titles (15-11's plan), counted on what they typed, for good, whether or not their copies are still on sale.
- Assumption (unconfirmed): only French and English titles are paired.
- Assumption (unconfirmed): one partner per title. « Boy! » stays a second result beside « Houseboy ».
- Assumption (unconfirmed): two titles with different numbers are never joined.
- Assumption (unconfirmed): the title shown is always one of a printing Binah has. A title known only from a source is said in the line, not used as the title.
- Assumption (unconfirmed): a request for one title is answered by the other language, as 15-11 does.
- Assumption (unconfirmed): a found request stays found after an undo, without a message.
- Assumption (unconfirmed): a title removed cannot be put back from the site.
- Assumption (unconfirmed): the catalogue's editions are queued once for 15-05's lookup: some 70 in dev, two every two minutes, so a little over an hour, within Open Library's shared budget.
- Assumption (unconfirmed): the split in three, 15-15 beside 15-12.

## Targets

### Migration `20261231180000_one_book_two_titles`

(Rename if a later one lands first.) One transaction.

1. `lock_timeout`, `LOCK TABLE` (above).
2. `CREATE INDEX "Book_workAuthor_idx" ON "Book"("workAuthor")`; `@@index` in `schema.prisma` if the ignored column allows it, else named in the migration's header as 15-11 does for its partial index.
3. `binah_title_pairs(authors)`: `plpgsql STABLE`, qualified names, `SET search_path = pg_catalog, public`.
4. `binah_regroup_authors(authors, lone)`; `binah_regroup_books` is dropped.
5. `CREATE OR REPLACE`: `binah_lock_book_keys` and `binah_lock_works` (the author's key; a typed author that names nobody keeps today's text key), `binah_book_stock_changed`. `binah_refresh_book_stock` and `binah_refresh_work_stock` do not change.
6. `binah_title_links_changed()` and the five triggers.
7. Regroup the authors that have a candidate, refresh the works touched.
8. `UPDATE "BookEdition"` to `UNKNOWN` with no date: `isbn` not null, `titleLinksStatus` null, its book in `fr` or `en`, and a printing of the same `workAuthor` in the other of the two. It fires no trigger (`BookEdition_search_text` is on three other columns).

The header says the pair rule, the lock key, and that 15-11's header is superseded on both.

### API, `catalog`

- `works.ts`: the header comment; `Printing` gains `workKey`; `isWork`: the typed key is one of the work's keys (null key: as 15-11 leaves it).
- `title-aliases/title-aliases.ts`:
  - `setCopyOtherTitle`: `lockWorks(tx, [bookId])` first;
  - `releaseClaims`: keeps an alias with two vouchers, or that names the other title of its work;
  - `tombstoned`, `nearTombstone`: also true when a printing of the **typed** title, by the same `workAuthor`, has a removed alias naming this book's title;
  - `removeAlias`: `lockWorks`, then today's removal; when the alias names the other title of its work, every alias between the two titles, live or not, is removed in both directions, on every printing. Answers `separated`, the ids of the printings that leave, for the journal line (`TITLE_ALIAS_REMOVED`, unchanged);
  - `bookTitles`: today's exclusion of links inside the work goes; the work's other title shows once, spelled as its oldest printing, `linkedSlug: null`, `separates: true`, its `id` an alias between the two titles that is not removed, live or not (either direction: the undo is the same);
  - `titleSuggestions`: an alias with neither an open source nor two vouchers, and that names a catalogue book in the list, is not in `own`: the book stays in `catalogue`.
- `title-links/title-links.job.ts`, `write`: `lockWorks` after the edition's row.
- `search.service.ts`: `found` and `pageItems` (« The words a reader needs »), for an ISBN too; `titleLanguage` from `workHead`. `suggest` follows.
- `in-stock-copies.ts`, `bookOffers`: the printing's `title` and `workKey`. `books.service.ts`: `title` null when the key is the head's.
- `listings/title-alias-removal.controller.ts`: the retry.

### Contract

- `BookCardDto.titleLanguage: string | null`; `OfferDto.title: string | null`; `BookPageTitleDto.separates: boolean`. `matchedAlias`'s description. Then `pnpm run generate:api`.

### Web

- `components/catalog/languages-line.tsx` (`titleLanguage`), `book-card.tsx`, `components/search/use-live-search.ts`.
- `app/[locale]/(reader)/books/[slug]/page.tsx`, `offer-row.tsx`: title and language on a row that has its own title, even when every copy is in one language; the accessible names; `add-to-cart`'s title.
- `components/catalog/book-titles.tsx`: the confirmation when `separates`.
- Messages fr/en. Components: those already there (shadcn).

### Not touched

`cart/`, `orders/`, `shelf/`, `inventory/`, `requests/`, `home/`, `book-cards.ts`, `discover.service.ts`, `sitemap-books.service.ts`. A change there is a sign something went wrong.

## Tests that will move, and why

| Test | Becomes | Why |
|---|---|---|
| `title-aliases.e2e-spec.ts`, cases where two shops type one link between two catalogue books and then expect two results | one result, and the line without a link; one new case keeps the old assertions with a single shop | criterion 4 |
| `title-aliases.e2e-spec.ts` « 2. the form offers the book's live titles… » | the title one shop typed keeps its place when it names no catalogue book; a new case for one that does | criterion 11 |
| `title-links.e2e-spec.ts`, a link to a catalogue book | one result | criterion 1 |
| `works.e2e-spec.ts`, the lock's key | same assertions, the author's key | « Locks » |
| the p95 fixture | 400 more pairs | criterion 13 |

Any other test that changes is a bug in the code, not in the test.

## Test Plan

- The recomputation in `works.e2e-spec.ts` is written in TypeScript from the three tables, without the SQL functions.
- Deadlocks: 15-11's two kinds (twenty rounds in `Promise.all`; a forced cycle with `fixtures/forced-deadlock.ts`).
- No test calls Open Library or Wikidata (fake adapters).

```bash
binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/works.e2e-spec.ts
binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/title-aliases.e2e-spec.ts
CI=true binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/search.e2e-spec.ts -t "p95"
pnpm --filter @binah/web exec vitest run __tests__/book-page.test.tsx
pnpm run generate:api
heavy pnpm run typecheck
binah-heavy ai-flow verify --story    # once, at the end
```

## Acceptance Traceability

| # | Criterion | Proof (to write) |
|---|---|---|
| 1 | one result, the site's title | `apps/api/test/search.e2e-spec.ts` |
| 2 | why this result | `apps/api/test/search.e2e-spec.ts`, `apps/web/__tests__/search-listings.test.tsx`, `live-search.test.tsx` |
| 3 | the page and its addresses | `apps/api/test/books.e2e-spec.ts`, `apps/web/__tests__/book-page.test.tsx`, `seo-metadata.test.ts` |
| 4 | one shop, then two | `apps/api/test/title-aliases.e2e-spec.ts`, `works.e2e-spec.ts` |
| 5 | never two books in one | `apps/api/test/works.e2e-spec.ts` |
| 6 | the undo | `apps/api/test/title-aliases.e2e-spec.ts`, `title-links.e2e-spec.ts`, `apps/web/__tests__/title-aliases.test.tsx` |
| 7 | a late link, and requests | `apps/api/test/reader-requests.e2e-spec.ts`, `checkout.e2e-spec.ts` |
| 8 | writes that cross | `apps/api/test/works.e2e-spec.ts` |
| 9 | one language in stock, filters | `apps/api/test/search.e2e-spec.ts`, `apps/web/__tests__/search-listings.test.tsx` |
| 10 | the exact copy | `apps/api/test/checkout.e2e-spec.ts` |
| 11 | the studio, a request, the suggestions | `apps/api/test/seller-listings.e2e-spec.ts`, `seller-requests.e2e-spec.ts`, `title-aliases.e2e-spec.ts` |
| 12 | the migration | `apps/api/test/migrations/one-book-two-titles.e2e-spec.ts` |
| 13 | speed | `apps/api/test/search.e2e-spec.ts` (p95), numbers in `tasks.md` |
| 14 | browser check | `tasks.md`, `## Result` |

## Situations for the review

Checkpoint A:
1. Can one shop alone make a pair: two copies, both sides of the link, a claim dropped then typed again, its own sheet for the other book?
2. Can one shop alone break a pair, or take a title's only place?
3. An undo, then every way back in: the source again, two shops, the reverse title, another spelling, a new printing, a title corrected.
4. Every write of an alias or a voucher holds the author's key first; every write of a `Book` still does.
5. A pair whose oldest printing is deleted; the same deletion while the link is being written.
6. The old code on the new database; the rollback; a stock write under way during the migration.

Checkpoint B:
7. The « why » line: by title, author, ISBN, publisher, a typo; when both titles match (« boy »); under a language filter.
8. The price and the shops of the card, the live search and the page agree, for each filter.
9. A reader on `/fr` who buys the English copy: what the row, the cart and the order say.
10. A request found by the other title, then an undo.

## Review findings
