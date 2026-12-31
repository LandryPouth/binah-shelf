# Plan — Story 15-12

## Implementation Context

- Execution mode: **`STRICT`**. Risk: **high**. Triggers behind every search, the key of the lock every stock write takes, and a wrong pair shows the wrong book to a buyer. One new admin write route, behind the existing role and second factor. No money, no personal data. TDD for the pairs, the undo, the owner's link, the requests after an undo, the locks and the search equivalence.
- Starts from the branch of 15-13 (itself on 15-11, review fixes included). Read the final code, not this plan's memory of it: this branch was cut before 15-11's last fixes (its migration and `works.ts` have moved since).
- **Two checkpoints**, each reviewable alone: A, the database and the writes (tasks 1 to 6); B, what readers and the owner see (tasks 7 to 12). The review of A starts while B is written.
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
| Deleting the shops' answers at an undo | A removal by mistake would lose them for good; hidden at reading, they come back with the link. |
| The owner typing the other title | A typing slip would link nothing, or the wrong book: picked in the catalogue instead. |

### Which titles are paired

`public.binah_title_pairs(authors text[])` answers `(keyFr, keyEn)`. For the books of those compared authors:

1. **Candidates**: each alias not removed of a printing `b` with `b."workKey"` not null, `b."language"` and `a."language"` being `fr` and `en` in either order, and a printing that has `workKey = binah_work_key(a."title", b."author")` **and** the alias's language. Both keys differ.
2. **Evidence**, grouped by `(keyFr, keyEn)` over both directions, the best kind that holds and its date:
   - `0`, the owner: an alias from `OWNER`; its `createdAt`;
   - `1`, an open source: an alias from `OPEN_LIBRARY`, `WIKIDATA` or `BNF`; the oldest `createdAt`;
   - `2`, the shops: two distinct `BookTitleAliasVoucher."storeId"`; the date of the **second** shop's first voucher.
   - The date is never before both printings exist: `greatest(date, min(createdAt) of each key's printings)`. A book listed later never takes a title's partner because its link is older.
3. **Refused**:
   - a removed alias on a printing of one key, **in the language of the other key's printing**, names the other key. A removed alias in a third language refuses nothing here;
   - the volumes: `binah_title_volume(title)` differs (`IS DISTINCT FROM`), or both titles have digits and their digit groups, in order, differ (`regexp_replace(title, '[^0-9]+', ' ', 'g')`, trimmed).
4. **One partner each**: a loop in the order kind, date, a `TRANSLATION` before a `VARIANT`, then `id`; a pair is taken when neither key has a partner.

- `binah_title_volume(title)`, immutable, on `binah_normalise(title)`: the number after the whole word `tome`, `volume`, `vol`, `book`, `livre` (a dot and spaces allowed) or after `t.`, in digits or in Roman numerals from 1 to 39, as an integer; null when none. « Tome II » is 2. « Livre civil » has none (`civil` is no Roman number of the pattern).
- `createAlias`, when an open source or the owner lifts an existing alias to its source, sets `createdAt` to now: it is the day that link became sure. Without it an old one-shop title would outrank an open source's link already in place. `createdAt` only orders a book's titles elsewhere.
- Vouchers count, not claims: a book does not split when a copy leaves. Only an approved shop can write one (`ownApprovedShop`, on every route that reaches `setCopyOtherTitle`). A shop suspended later still counts: the owner removes the title if it was wrong.
- An `OWNER` alias is always live and of full weight (`aliasIsLive`, `aliasIsFull`), like an open source's; it is not in `OPEN_SOURCES` (no record to name).
- `releaseClaims` keeps a `SELLER` alias that two shops ever vouched for, or that names the other title of its own work (one shop on each side: one voucher per alias): it is what holds the pair. It keeps no weight of its own in the search (15-03's rule), and needs none: the other printing is in the work.
- `binah_work_key` costs about 0.2 ms and runs only for the aliases that can count (the owner's, an open source's, removed, or with a voucher): a few per author.

### A removal, and the owner's link

- **Removing** the title T, in the language L, of the book B. When the catalogue has printings P of T in L by the same `workAuthor`, the separation is written on **both sides**: a removed row on each printing of B's title in B's language naming T in L, and on each P naming B's title in B's language. An alias already there becomes the removed row; else one is created removed (`CATALOGUE_MATCH`, `removedAt`, `removedBy`). So it holds after either book is deleted.
- Without such a printing, today's removal, unchanged.
- A new spelling of the same letters stays refused to sellers (`nearTombstone`, 15-03). 15-03's `tombstoned` (« any language ») stays for what **shops** type on that book. For an open source it looks at the link's own language only: an English title is not refused because a German label was removed.
- **Linking**, `linkTitles(tx, slug, otherSlug)`, in the caller's transaction:
  1. read both printings, `lockWorks`, read them again;
  2. refuse, 409 `TITLES_NOT_LINKABLE`: an author that names nobody or differs, languages not `fr` and `en`, one key, volumes; 409 `TITLE_ALREADY_JOINED`: either key has another partner. An unknown address is 404 `BOOK_NOT_FOUND`;
  3. delete the other removed rows between the two keys, in both directions and in their two languages; write or lift the alias of each of the two printings: `OWNER`, `removedAt` null, `createdAt` now, `linkedBookId` the other;
  4. check that both now have one `workId`, else 409 `TITLES_NOT_LINKABLE`: the database's rule is the only judge.
- Already joined together: 204, nothing written, no journal line.
- The owner's word is a source of the alias, not a flag on the book: same table, same undo, same recomputation.

### Requests after a removal

- `listings` never calls `requests`. A registry, `TitlesSeparatedHooks`, copies `CopyPublishedHooks` (`listings/copy-published-hooks.ts`): `requests` registers what a separation does; the removal runs it in its own transaction, after the regroup, with the printings of both titles.
- **An answer is of the request's book** when the current book of its copy (or `RequestAnswer.bookId` once the copy is gone) has the `workId` of the request's book. A request with no book, or an answer with neither, keeps today's rule: listed. One function in `requests/`, read by `mine` (requests and supports) and by the seller's `answeredByMe` / `myAnswer`. `workId` is `@ignore` in Prisma: one raw read for the page's ids.
- **The hook**, on the `FOUND`, not hidden requests of those printings, locked in `id` order (`FOR NO KEY UPDATE`, after the work's keys, as a publish does):
  - own fitting offers (`inStockOffersOf`, `offerFits`): stays `FOUND`, the recorded facts rewritten from them (`foundFacts`): the home's « Demande exaucée » reads the record;
  - else an own answer by a copy: stays `FOUND`, the facts taken from those answers;
  - else `expiresAt` still ahead: `OPEN`, the five `found*` columns null (CHECK `BookRequest_found_facts`);
  - else unchanged: `foundView` already lists no shop.
- A message still queued for a request opened again is dropped: `foundMessage` answers null unless `FOUND`.
- A reader may then have more than 10 open requests: accepted. `mine` reads their open ids without `take: OPEN_MAX`.
- **The message** (`foundMessage`): the template keeps its four variables, the first gains the words of the spec's table. It reads the fitting offers of the moment and takes the one at the recorded lowest price; when its title or language differs from the request's book, it is named. No such offer any more: today's words. A language not known is not said.

### Locks

**Class 506, keyed on the compared author.** The key of a printing is `coalesce("workAuthor", "id"::text)`. Both titles of a pair have one compared author, so one key covers a work whatever the links do: no list of keys to discover, no loop when a link appears meanwhile. `workAuthor` is null for an author that names nobody: alone, on its id, as today.

- Cost: two stock writes on two books of one author now queue, for the few milliseconds of a transaction. The keys are already folded onto 1 024 values, so unrelated books queue today too.
- 15-11's order stands. One row is added:

| # | Lock | Taken by |
|---|---|---|
| 1 to 5 | as 15-11's plan | unchanged, 4 being the author's key |
| 6 | rows of `BookTitleAlias` and its vouchers | after 4 only: `setCopyOtherTitle`, `removeAlias`, `linkTitles` and the title job call `lockWorks` first |
| 7 | rows of `BookRequest` | after 6: the removal's hook (a publish already takes them after its book) |

- The title job takes the edition's row (1), then `lockWorks` (4), as a publish does. `removeAlias` reads the alias, locks its book's work, then reads the alias again `FOR UPDATE`.
- The withdrawal releases its claims after its stock write, which already holds the key (today's order).
- What crosses anyway is run again by the retries of 15-11. The admin's removal and link gain `onceMoreIfCrossed(…, referenceDecided)`; the job already sets an edition aside and tries again.
- Two sessions, one writing the link and one creating the other printing: the second waits for the author's key, then reads what the first committed. Whichever comes first, the pair is found.

### Triggers

| Trigger | When | What |
|---|---|---|
| `Book_stock_summary*` (exist) | every write of a book | `binah_book_stock_changed()`, new body: old and new **authors** locked, then regrouped |
| `BookTitleAlias_pairs_insert`, `_update`, `_delete` | `AFTER`, per statement, transition tables | only the rows of the owner, of an open source, or removed, and in an update only when `source`, `removedAt`, `title`, `language` or `bookId` changed |
| `BookTitleAliasVoucher_pairs_insert`, `_delete` | `AFTER`, per statement | the vouchers' authors |

- All end in one function, `binah_regroup_authors(authors text[], lone uuid[])`: lock the authors, compute their pairs, set `workId` and `workRayon` where they differ, answer the works left and joined; the caller refreshes those with `binah_refresh_work_stock`.
- It regroups every printing of the author: simplest, and right after an undo. Dev data: six books at most by one author. A collection or a publisher typed as the author (« Hachette ») shares one key and regroups all its books: criterion 13 bounds it at 500 printings. Over the bound, regroup only the keys the write touches and their partners, before and after; the lock stays the author's.
- An alias deleted with its book by the cascade finds no book to read: it does nothing, the book's own trigger regroups the author.
- A seller's first link (a `SELLER` alias, one voucher) regroups its author and changes nothing.
- Authors are joined from `unnest`, never `= ANY` (15-11's lesson on large batches).

### The migration on a live database

- **No column is added or computed again** (`binah_work_author` and `binah_work_key` do not change), so no table is rewritten and **readers are never blocked**. 15-11's migration blocks them about 12 s for 20 000 books; this one does not.
- **The enum value alone first**: `ALTER TYPE … ADD VALUE` cannot be used in the transaction that adds it, so `OWNER` has its own migration, before this one.
- `SET LOCAL lock_timeout = '5s'`, then, one statement each, in this order, all `IN EXCLUSIVE MODE`: `"BookEdition"`, `"Listing"`, `"Store"`, `"Book"`, `"BookTitleAlias"`, `"BookTitleAliasVoucher"`.
  - `EXCLUSIVE` and not `SHARE ROW EXCLUSIVE`: only the former waits for `SELECT … FOR UPDATE / FOR SHARE / FOR KEY SHARE` (table lock `ROW SHARE`), which a write takes before it writes. So no write that locked under the old key is still running when the key changes. Plain reads (`ACCESS SHARE`) pass.
  - 15-11's order (`Listing`, `Store`, `Book`) is kept, with `BookEdition` **before** them: every write takes the edition, then its copies (`lockLeftEdition`, `resolveBook`, the title job). After `Book`, an edit holding its edition and waiting for its copy would be a sure deadlock with the migration.
  - What can still cross: a seller's write between its shop and its edition, or a publish between its book and its copy. Postgres then cancels that write (run again by the app) or the whole migration, never a part of it.
- A migration cancelled, or a long transaction in the way after 5 s, applies nothing: `prisma migrate resolve --rolled-back`, then deploy again.
- The code of 15-13 runs unchanged on the migrated database: it groups by `workId` already; only the new words are missing. It never meets an `OWNER` row, which only the new code writes.
- **Rollback**: the triggers and functions go, 15-11's bodies come back, the authors that had a pair are regrouped with them and refreshed. Lossless for the pairs: derived data. The `OWNER` aliases become `CATALOGUE_MATCH`, since the old client does not know the value: the owner's own links are lost, the removals stay. The enum value stays (harmless). The editions queued stay queued. Requests opened again stay open.

### The words a reader needs

- **Why this result** (criterion 2). 15-11 compares an alias with the printings' own text. Here « houseboy » matches the English printing by its own title, so no line would show. The rule becomes: the page's works are read once more in `scored` (at most 25 works, already materialised, works of several printings only); when a printing with another `workKey` than the shown one, or an alias, has a better tier than every printing with the shown key, its title and language are the line.
- **The title's language** on the card (`titleLanguage`): the web shows the languages line from two languages, or when the only one is not the title's.
- **The copy's own title** on the page (`OfferDto.title`): null when it is the page's. It is also what the cart and the order write, since both read the copy's printing.
- **The phone's bar**: 15-13 gives it the offers shown (`offersIn`). When every one has a `title`, it says « title · language » above the price, and nothing else changes; its « Ajouter au panier » takes `title ?? book.title` for the cart's words and its accessible name. With the same title in another language, the tag under the page's title already says the language (15-11).
- **JSON-LD**: `alternateName` keeps the titles of full weight, so the `separates` entry has `fullWeight: true` whatever its row's own weight. `workTranslation` needs a page of its own (`linkedSlug`): gone for a pair, which is one page.

### Speed (criterion 13)

15-11's worst line is 96 ms on a busy machine, so nothing is added where the time goes:

- No new table, join or condition in `ranked`, `matches`, the facets, the counts or the no-word path. Pairs are paid at write time.
- A pair is one work instead of two: one row less in each summary.
- The only new read is the line above: page works of several printings, by a scan of `scored` that is already in memory.
- Works of several printings go through the slower branch of `found`; pairs add to them.
- Proof: three runs of the p95 test on the starting commit and three on the branch, in the same hour, medians compared. The fixture gains 400 pairs (the book after each open-source alias, `i % 50 = 0`, takes the alias's title, the same author and the other language) and the line `pairedTitle` (an English title, `lang: 'fr'`). Its `linkedBookId` rows stay as they are.
- A line over 100 ms fails, on a quiet machine. A line more than 10 ms above its start (5 ms is within the noise at 96 ms): `EXPLAIN (ANALYZE, BUFFERS)` in `## Result`, and first cut the « why » read down to works whose two keys differ. The budget is never raised.
- **The writes** (criterion 13), in the same test run: 500 printings under one author's name, 20 of them with an alias; twenty publishes of a new title, median under 200 ms; ten holds at once on ten of its books, all done within 1 s. The numbers of the starting commit are written beside.

### The one-time queue

Every `fr` or `en` edition with an ISBN and `titleLinksStatus` null, rather than queuing the author's other editions each time a printing is created:

- one statement, once, and no new work or lock in a seller's publish. Sellers' editions already queue themselves (`queueTitleLinks`);
- the link is then stored before the other title arrives, and `NONE` is looked up again after 30 days: both cases are covered;
- about 200 editions in dev, two every two minutes: some 3 h 30, within the job's half of Open Library's 15 requests a minute. Sellers' editions are not starved: the job takes turns between proposers, the catalogue being one of them.

### The split

| Story | Holds | Mode |
|---|---|---|
| **15-12** | the pairs, the undo; search, live search, page, addresses, requests (card, criterion 1) | `STRICT` |
| **15-14** | home, idle search shelves, « Du même rayon », « Pour vous », « Demandes », sitemap, the cover in the title's language (card, criterion 2) | `STANDARD`, after 15-12 |
| **15-15** | the copy's language in the cart, the kept books and the order (card, criterion 3) | `STANDARD`, any time after 15-11 |

The owner's link came in on 31/12 and makes 15-12 larger; « Size », below.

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

### Size

Too large for one comfortable pull request. Recommended cut, not made: the owner's link (criterion 15, task 5 and its web part, task 11) as **15-16**, right after 15-12. 15-12 would keep the enum value and its rank in the pair function, so that 15-16 has no migration: only the two routes, the list and their words move. Until then the removal's confirmation would say « never joined again ». The rest cannot be cut: a pair without its undo, its requests or its words would mislead a buyer.

### What 15-12 changes in 15-13

Read in 15-13's plan and its code under way on 31/12; to be read again on its final code.

- `catalog/book-resolution.ts`, `printingOf`: its candidates are the printings of the typed **title** (`workKey`), never of the work (`workId`). Rule 3 (« the printing itself changes language ») and 15-13's sentence « the work has no printing in the new language » become « no printing **with this title** in the new language ». Planned so already: a comment and a test on a pair; code only if the final version reads `workId`.
- `removeIfOrphan`: no code. Its « printings of the work » now include the other title: an emptied « Houseboy » stays while « Une vie de boy » has a copy, and both go with the last one. Wanted. One test.
- Its calls to `lockWorks`: unchanged, the key is the author's. Comments.
- `isbn-facts.service.ts`, `correct`: no code, the twin is a same title. The author's correction locks both authors (old book, typed author).
- `books/[slug]/page.tsx`: `OffersBar` and the rows get the copy's title and language; `languageOf` also answers when the copy has its own title, even on a page of one language. `lib/books.ts`, `offersIn`: keeps `title` on the offers it returns. `lib/seo.ts`: nothing.
- Tests: the lock's key in `works.e2e-spec.ts`; the crossing rounds with an author corrected.
- 15-13's `spec.md` is corrected by 15-12's pull request, not before: the story is being coded.

### Assumptions

- Decision (owner, 2026-12-31): a link given by the owner alone is sure. It amends the epic's decision 6.
- Decision (owner, 2026-12-31): a found request opens again when the link is removed and its answer was not of its own book.
- Decision (owner, 2026-12-31): the message to the reader names the copy's title and language. Requests still match across the two languages, a school's too.
- Assumption (unconfirmed): the owner's link comes before the open sources', and lifts an earlier removal of the same two titles.
- Assumption (unconfirmed): a title that has a partner must be separated first; the owner's link never replaces one silently.
- Assumption (unconfirmed): an open source replaces a pair made by two shops; otherwise the link that became sure first wins.
- Assumption (unconfirmed): the bounds of criterion 13 for the writes (500 printings, 200 ms, 1 s).
- Assumption (unconfirmed): two different shops are enough to join two titles (15-11's plan), counted on what they typed, for good, whether or not their copies are still on sale.
- Assumption (unconfirmed): only French and English titles are paired.
- Assumption (unconfirmed): one partner per title. « Boy! » stays a second result beside « Houseboy ».
- Assumption (unconfirmed): two titles with different numbers, or a volume's number in only one of them, are never joined.
- Assumption (unconfirmed): the title shown is always one of a printing Binah has. A title known only from a source is said in the line, not used as the title.
- Assumption (unconfirmed): a request for one title is answered by the other language, as 15-11 does.
- Assumption (unconfirmed): a found request that has its own book's copy stays found after an undo. The removal sends no message; a request opened again sends one when it is found again.
- Assumption (unconfirmed): every French or English edition of the catalogue with an ISBN is queued once for 15-05's lookup (« The one-time queue »).
- Assumption (unconfirmed): the split in three, 15-15 beside 15-12.

## Targets

### Migration `20261231170000_title_alias_source_owner`

`ALTER TYPE "BookTitleAliasSource" ADD VALUE IF NOT EXISTS 'OWNER'`, alone. `schema.prisma` follows. Rollback: a no-op, said in its file.

### Migration `20261231180000_one_book_two_titles`

(Rename both, in this order, if a later one lands first.) One transaction.

1. `lock_timeout`, `LOCK TABLE` (above).
2. `CREATE INDEX "Book_workAuthor_idx" ON "Book"("workAuthor")`; `@@index` in `schema.prisma` if the ignored column allows it, else named in the migration's header as 15-11 does for its partial index.
3. `binah_title_volume(title)`: `sql IMMUTABLE`. `binah_title_pairs(authors)`: `plpgsql STABLE`, qualified names, `SET search_path = pg_catalog, public`.
4. `binah_regroup_authors(authors, lone)`; `binah_regroup_books` is dropped.
5. `CREATE OR REPLACE`: `binah_lock_book_keys` and `binah_lock_works` (the author's key; a typed author that names nobody keeps today's text key), `binah_book_stock_changed`. `binah_refresh_book_stock` and `binah_refresh_work_stock` do not change.
6. `binah_title_links_changed()` and the five triggers.
7. Regroup the authors that have a candidate, refresh the works touched.
8. `UPDATE "BookEdition"` to `UNKNOWN` with no date: `isbn` not null, `titleLinksStatus` null, its book in `fr` or `en`. It fires no trigger (`BookEdition_search_text` is on three other columns).

The header says the pair rule, the lock key, and that 15-11's header is superseded on both.

### API, `catalog`

- `works.ts`: the header comment; `Printing` gains `workKey`; `isWork`: the typed key is one of the work's keys (null key: as 15-11 leaves it).
- `title-aliases/title-aliases.ts`:
  - `setCopyOtherTitle`: `lockWorks(tx, [bookId])` first;
  - `releaseClaims`: keeps an alias with two vouchers, or that names the other title of its work;
  - `tombstoned`: also true when a printing of the **typed** title, by the same `workAuthor`, has a removed alias naming this book's title in this book's language; for an open source, on this book, only in the link's own language (« A removal, and the owner's link »);
  - `createAlias`: `createdAt` when a source lifts an alias; an `OWNER` alias keeps its source;
  - `aliasIsLive`, `aliasIsFull`: `OWNER`;
  - `removeAlias`: `lockWorks`, then the alias read again `FOR UPDATE`, then the separation on both sides. Answers `separated`, the ids of the printings that leave, for the journal line (`TITLE_ALIAS_REMOVED`, unchanged) and the hook;
  - `linkTitles`, `titleCandidates` (new): the printings of the same `workAuthor` in the other of `fr` and `en`, one per `workKey` (the oldest), those the volumes refuse left out, `joinedWith` the title of their partner or null; by title, at most 100;
  - `bookTitles`: today's exclusion of links inside the work goes; the work's other title shows once, spelled as its oldest printing, `linkedSlug: null`, `separates: true`, `fullWeight: true`, its `id` an alias between the two titles that is not removed, live or not (either direction: the undo is the same);
  - `titleSuggestions`: an alias with neither an open source nor two vouchers, and that names a catalogue book in the list, is not in `own`: the book stays in `catalogue`. The author is compared by `workAuthor`; by `searchAuthor`, as today, when it names nobody.
- `title-links/title-links.job.ts`, `write`: `lockWorks` after the edition's row.
- `search.service.ts`: `found` and `pageItems` (« The words a reader needs »), for an ISBN too; `titleLanguage` from `workHead`. `suggest` follows.
- `in-stock-copies.ts`, `bookOffers`: the printing's `title` and `workKey`. `book-offers-read.ts`: `InStockOffer` gains `title` and `language`. `books.service.ts`: `title` null when the key is the head's.
- `listings/title-alias-removal.controller.ts`: the retry, the hook.
- `listings/title-links.controller.ts` (new), `@Roles('ADMIN')`, so the second factor holds as for the removal, and anyone else gets 404 (`RolesGuard`):
  - `GET /v1/admin/title-links/candidates?slug=`: `{ title, language, items: [{ slug, title, author, joinedWith }] }`; an empty list when the author names nobody or the language is not `fr` or `en`;
  - `POST /v1/admin/title-links` `{ slug, otherSlug }`: 204; the errors above; one journal line `TITLE_ALIAS_ADDED` (both books, both titles, the removals lifted).
- `listings/titles-separated-hooks.ts` (new), beside `copy-published-hooks.ts`.
- `admin/journal-kinds.ts` and `packages/shared/src/audit.ts`: `TITLE_ALIAS_ADDED: 'moderation'`.

### API, `requests` (« Requests after a removal »)

- `answers-of-book.ts` (new): the one rule, and the hook. `requests.module.ts` registers it.
- `reader-requests.service.ts`: `mine`. `seller-requests.service.ts`: `answeredByMe`, `myAnswer`. `request-sweeps.service.ts`: `foundMessage`. No change of contract.

### Contract

- `BookCardDto.titleLanguage: string | null`; `OfferDto.title: string | null`; `BookPageTitleDto.separates: boolean`. `matchedAlias`'s description. Then `pnpm run generate:api`.

### Web

- `components/catalog/languages-line.tsx` (`titleLanguage`), `book-card.tsx`, `components/search/use-live-search.ts`.
- `app/[locale]/(reader)/books/[slug]/page.tsx` (`OffersBar`, « The words a reader needs »), `offer-row.tsx`: title and language on a row that has its own title, even when every copy is in one language; the accessible names; `add-to-cart`'s title.
- `components/catalog/book-titles.tsx`: the confirmation when `separates`; for the admin it renders without any title too, with « Réunir avec un autre titre » unless a title `separates`.
- `components/catalog/join-titles.tsx` (new, loaded for the admin only): `Overlay` (drawer on a phone, window on a computer), the list in a `ScrollArea` at its edge, one `Button` per book, at least 44 px high, then `AlertOverlay`. `lib/title-aliases.ts`: the two calls, with the gate's refusals of `removeTitleAlias`.
- Messages fr/en: the spec's table, and the journal's `TITLE_ALIAS_ADDED`. Components: those already there (shadcn).

### Not touched

`cart/`, `orders/`, `shelf/`, `inventory/`, `home/`, `book-cards.ts`, `discover.service.ts`, `sitemap-books.service.ts`. A change there is a sign something went wrong.

## Tests that will move, and why

| Test | Becomes | Why |
|---|---|---|
| `title-aliases.e2e-spec.ts`, cases where two shops type one link between two catalogue books and then expect two results | one result, and the line without a link; one new case keeps the old assertions with a single shop | criterion 4 |
| `title-aliases.e2e-spec.ts` « 2. the form offers the book's live titles… » | the title one shop typed keeps its place when it names no catalogue book; a new case for one that does | criterion 11 |
| `title-links.e2e-spec.ts`, a link to a catalogue book | one result | criterion 1 |
| `works.e2e-spec.ts`, the lock's key | same assertions, the author's key | « Locks » |
| `title-aliases.e2e-spec.ts`, a removal's rows | the same assertions, and the row on the other book | « A removal » |
| `title-links.e2e-spec.ts`, a title removed in another language | an open source's title in its own language is written | criterion 6 |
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
binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/reader-requests.e2e-spec.ts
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
| 3 | the page and its addresses | `apps/api/test/books.e2e-spec.ts`, `apps/web/__tests__/book-page.test.tsx`, `seo-metadata.test.ts`, `json-ld.test.tsx` |
| 4 | one shop, then two | `apps/api/test/title-aliases.e2e-spec.ts`, `works.e2e-spec.ts` |
| 5 | never two books in one | `apps/api/test/works.e2e-spec.ts` |
| 6 | the undo | `apps/api/test/title-aliases.e2e-spec.ts`, `title-links.e2e-spec.ts`, `apps/web/__tests__/title-aliases.test.tsx` |
| 7 | a late link, and requests | `apps/api/test/reader-requests.e2e-spec.ts`, `seller-requests.e2e-spec.ts`, `checkout.e2e-spec.ts` |
| 8 | writes that cross | `apps/api/test/works.e2e-spec.ts` |
| 9 | one language in stock, filters, the bar | `apps/api/test/search.e2e-spec.ts`, `apps/web/__tests__/search-listings.test.tsx`, `book-page.test.tsx` |
| 10 | the exact copy | `apps/api/test/checkout.e2e-spec.ts` |
| 11 | the studio, a request, the suggestions | `apps/api/test/seller-listings.e2e-spec.ts`, `seller-requests.e2e-spec.ts`, `title-aliases.e2e-spec.ts` |
| 12 | the migrations | `apps/api/test/migrations/one-book-two-titles.e2e-spec.ts` |
| 13 | speed, reads and writes | `apps/api/test/search.e2e-spec.ts` (p95), `works.e2e-spec.ts` (writes), numbers in `tasks.md` |
| 14 | browser check | `tasks.md`, `## Result` |
| 15 | the owner's link | `apps/api/test/title-aliases.e2e-spec.ts`, `title-links.e2e-spec.ts`, `apps/web/__tests__/title-aliases.test.tsx` |
| 16 | the message | `apps/api/test/reader-requests.e2e-spec.ts` |

## Situations for the review

Checkpoint A:
1. Can one shop alone make a pair: two copies, both sides of the link, a claim dropped then typed again, its own sheet for the other book?
2. Can one shop alone break a pair, or take a title's only place?
3. An undo, then every way back in: the source again, two shops, the reverse title, another spelling, a new printing, a title corrected.
4. Every write of an alias or a voucher holds the author's key first; every write of a `Book` still does.
5. A pair whose oldest printing is deleted; the same deletion while the link is being written.
6. The old code on the new database; the rollback, with an owner's link; a stock write, an edit and a publish under way during the migration.
7. The order of the links: two shops then a source, a source then two shops, an old one-shop title lifted by a source, a book listed after its link.
8. The owner's link against a removal, another partner, a volume, the same instant as a removal; the route by hand, by a seller, without the second factor.
9. An undo on a request answered by both titles, by the other one only, past its 60 days, hidden, with « moi aussi » readers, at the instant a shop answers it.

Checkpoint B:
10. The « why » line: by title, author, ISBN, publisher, a typo; when both titles match (« boy »); under a language filter.
11. The price and the shops of the card, the live search and the page agree, for each filter.
12. A reader on `/fr` who buys the English copy: what the row, the cart and the order say.
13. A request found by the other title, then an undo.

## Review findings

### Spec review

31/12/2026, one independent reviewer, each finding checked against the code.

**P1**

- [x] 1. The undo and the requests. Confirmed (`answerView`, `FoundBook`, `turnFound`). Answers of another book are not listed, the request opens again, its recorded facts follow: « Requests after a removal », criterion 7. Two consequences written: a request opened again may send a second « found » message, about another copy; the home reads the recorded facts, so they are rewritten.
- [x] 2. Criterion 5 against rule 6. Confirmed. Rule 6 and criterion 5 rewritten: the owner, then an open source, then two shops; then the link that became sure first (the second shop's voucher). Two holes closed with it: an alias lifted to a source kept its old date, and a book listed after its link could take a partner.

**P2**

- [x] 3. The migration's locks. Confirmed: `SHARE ROW EXCLUSIVE` does not conflict with `ROW SHARE`. All in `EXCLUSIVE`, `BookEdition` added.
- [~] 3, the order proposed. `BookEdition` goes first, not after `Book`: every write takes the edition before its copies (`my-listings.service.ts`, `remove` and `transaction`; `lockLeftEdition`'s comment), so the proposed order would make each edit under way a deadlock. 15-11's final order is kept for the rest.
- [x] 4. The phone's bar. Confirmed (`OffersBar` passes `book.title`). It names the copy's title and language; its button and the cart take the copy's title: criteria 9 and 10.
- [x] 5. A request found in the other language. The message names the copy's title and language: criterion 16. The Meta template does not change (its first variable gains words).
- [x] 6. Translated author names. Known limit.
- [x] 7. Volumes. Rule 5 and `binah_title_volume`; the older rule on numbers stays for « 2 » against « 3 » without a word before.
- [x] 8. Late printings. Every French or English edition with an ISBN is queued once: « The one-time queue » says why.
- [x] 9. « For good ». Rule 4 looks at the other title's language only; the removal is written on both books; what remains is a known limit (both books deleted, a title corrected).

**P3**

- [x] Criterion 4: a third shop's copy on each side.
- [x] Criterion 11: « as `CATALOGUE`, never as `ALIAS` »; the list compares `workAuthor`.
- [x] Criterion 13: 100 ms on a quiet machine, a rise above 10 ms explained; the writes measured on 500 printings of one author's name.
- [x] Criterion 8: an author corrected, and the owner's link.
- [x] The assumption about 15-13: « What 15-12 changes in 15-13 ».
- [x] `removeIfOrphan` keeps an emptied « Houseboy »: wanted, in the edge cases.
- [x] JSON-LD: `fullWeight: true` on the `separates` entry, criterion 3.

**The decisions of 31/12**

- [x] A. Requests opened again; the message's words.
- [x] B. The owner's link: criterion 15, decision 6 amended in the epic's index.
- [~] B, « a seller gets 403 ». An admin route answers **404** to anyone but a confirmed admin (`RolesGuard`, story 10-07; `title-aliases.e2e-spec.ts` checks it for a seller on the removal). 403 is for an admin without the second factor. Criteria 6 and 15 say so.
