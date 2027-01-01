# Plan — Story 15-12

## Implementation Context

- Execution mode: **`STRICT`**. Risk: **high**. Triggers behind every search, the key of the lock every stock write takes, and a wrong pair shows the wrong book to a buyer. No new route. No money, no personal data. TDD for the pairs, the undo, the requests after an undo, the locks and the search equivalence.
- Starts from the branch of 15-13 (itself on 15-11, review fixes included). Read the final code, not this plan's memory of it: this branch was cut before 15-11's last fixes (its migration and `works.ts` have moved since).
- **Two checkpoints**, each reviewable alone: A, the database and the writes (tasks 1 to 5); B, what readers see (tasks 6 to 11). The review of A starts while B is written.
- Two review passes in a row without P0/P1 to close (STRICT).
- Private test database: `binah-heavy` makes it by itself, since the branch carries a migration.

## Decisions

- **Criterion 12 narrowed (01/01/2027, orchestrator).** `20261231213100` adds two columns and fills them in one transaction, so reads of `BookRequest` and `BookTitleAliasVoucher` wait for its two updates. That includes every read that checks a title's link (`aliasLinkHolds`): a search waits too. Kept: `lock_timeout` bounds the wait for the lock to 5 s, the updates touch only the titles shops typed and the requests found, and splitting the migration would leave a state between the two to handle.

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

### Which titles are paired

`public.binah_title_pairs(authors text[])` answers `(keyFr, keyEn)`. For the books of those compared authors:

1. **Candidates**: each alias not removed of a printing `b` with `b."workKey"` not null, `b."language"` and `a."language"` being `fr` and `en` in either order, and a printing that has `workKey = binah_work_key(a."title", b."author")` **and** the alias's language. Both keys differ.
2. **Evidence**, grouped by `(keyFr, keyEn)` over both directions, the best kind that holds and its date:
   - `0`, the owner: an alias from `OWNER`; its `createdAt`. Nothing writes one before 15-16 (« Size »);
   - `1`, an open source: an alias from `OPEN_LIBRARY`, `WIKIDATA` or `BNF`; the oldest `createdAt`;
   - `2`, the shops: two distinct `BookTitleAliasVoucher."storeId"` with a `"publishedAt"` (a published copy carried the title; a draft vouches for nothing); the date of the **second** shop's first one.
   - The date is never before both printings exist: `greatest(date, min(createdAt) of each key's printings)`. A book listed later never takes a title's partner because its link is older.
3. **Refused**:
   - a removed alias on a French or English printing of one key, **in the other of the two languages**, names the other key. A removed alias in a third language, or on a printing in a third language, refuses nothing here;
   - the volumes: `binah_title_volume(title)` differs (`IS DISTINCT FROM`), or both titles have digits and their digit groups, in order, differ (`binah_title_digits`: a thousands separator is read through, « 20 000 » is « 20000 »).
4. **One partner each**: a loop in the order kind, date, a `TRANSLATION` before a `VARIANT`, then `id`; a pair is taken when neither key has a partner.

- `binah_title_volume(title)`, immutable, on `binah_normalise(title)`: every number after the whole word `tome`, `volume`, `vol`, `book`, `livre`, `partie`, `part` (a dot and spaces allowed) or after `t.`, in digits or in Roman numerals from 1 to 39, as a sorted array; « vol » as the title's first word is none (« Vol 714 »); null when none. « Tome II » is 2. « Livre civil » has none (`civil` is no Roman number of the pattern).
- `createAlias`, when an open source lifts an existing alias to its source, sets `createdAt` to now: it is the day that link became sure. Without it an old one-shop title would outrank an open source's link already in place. `createdAt` only orders a book's titles elsewhere.
- Vouchers count, not claims: a book does not split when a copy leaves. Only an approved shop can write one (`ownApprovedShop`, on every route that reaches `setCopyOtherTitle`). A shop suspended later still counts: the owner removes the title if it was wrong.
- An `OWNER` alias is always live and of full weight (`aliasIsLive`, `aliasIsFull`), like an open source's; it is not in `OPEN_SOURCES` (no record to name).
- `releaseClaims` keeps a `SELLER` alias that two shops ever vouched for, or that names the other title of its own work (one shop on each side: one voucher per alias): it is what holds the pair. It keeps no weight of its own in the search (15-03's rule), and needs none: the other printing is in the work.
- `binah_work_key` costs about 0.2 ms and runs only for the aliases that can count (the owner's, an open source's, removed, or with a voucher): a few per author.

### A removal

- **Removing** the title T, in the language L, of the book B. When the catalogue has printings P of T in L by the same `workAuthor`, the separation is written on **both sides**: a removed row on each printing of B's title in B's language naming T in L, and on each P naming B's title in B's language. An alias already there becomes the removed row; else one is created removed (`CATALOGUE_MATCH`, `removedAt`, `removedBy`). So it holds after either book is deleted.
- Without such a printing, today's removal, unchanged.
- A new spelling of the same letters stays refused to sellers (`nearTombstone`, 15-03). 15-03's `tombstoned` (« any language ») stays for what **shops** type on that book. For an open source it looks at the link's own language only: an English title is not refused because a German label was removed.
- The owner's own link, and a removal lifted, are 15-16's.

### Requests after a removal

- `listings` never calls `requests`. A registry, `TitlesSeparatedHooks`, copies `CopyPublishedHooks` (`listings/copy-published-hooks.ts`): `requests` registers what a separation does; the removal runs it in its own transaction, after the regroup, with the printings of both titles.
- **An answer is of the request's book** when the current book of its copy (or `RequestAnswer.bookId` once the copy is gone) has the `workId` of the request's book. A request with no book, or an answer with neither, keeps today's rule: listed. One function in `requests/`, read by `mine` (requests and supports) and by the seller's `answeredByMe` / `myAnswer`. `workId` is `@ignore` in Prisma: one raw read for the page's ids.
- **The hook**, on the `FOUND`, not hidden requests of those printings that were found with a printing no longer of their work (or with none recorded, review round 2), locked in `id` order (`FOR NO KEY UPDATE`, after the work's keys, as a publish does):
  - own fitting offers (`inStockOffersOf`, `offerFits`): stays `FOUND`, the recorded facts rewritten from them (`foundFacts`): the home's « Demande exaucée » reads the record;
  - else an own answer by a copy: stays `FOUND`, the facts taken from those answers;
  - else no printing it was found with is still of the work, and `expiresAt` still ahead: `OPEN`, the five `found*` columns null (CHECK `BookRequest_found_facts`);
  - else the facts are left (`foundView` already lists no shop); only the printings still of the work stay recorded.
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
| 6 | rows of `BookTitleAlias` and its vouchers | after 4 only: `setCopyOtherTitle`, `removeAlias` and the title job call `lockWorks` first |
| 7 | rows of `BookRequest` | after 6: the removal's hook (a publish already takes them after its book) |

- The title job takes the edition's row (1), then `lockWorks` (4), as a publish does. `removeAlias` reads the alias, locks its book's work, then reads the alias again `FOR UPDATE`.
- The withdrawal releases its claims after its stock write, which already holds the key (today's order).
- What crosses anyway is run again by the retries of 15-11. The admin's removal gains `onceMoreIfCrossed(…, referenceDecided)`; the job already sets an edition aside and tries again.
- Two sessions, one writing the link and one creating the other printing: the second waits for the author's key, then reads what the first committed. Whichever comes first, the pair is found.

### Triggers

| Trigger | When | What |
|---|---|---|
| `Book_stock_summary*` (exist) | every write of a book | `binah_book_stock_changed()`, new body: old and new **authors** locked, then regrouped |
| `BookTitleAlias_pairs_insert`, `_update`, `_delete` | `AFTER`, per statement, transition tables | only the rows of the owner, of an open source, or removed, and in an update only when `source`, `removedAt`, `title`, `language` or `bookId` changed |
| `BookTitleAliasVoucher_pairs_insert`, `_update`, `_delete` | `AFTER`, per statement | the vouchers' authors (insert and update: those with a `publishedAt`) |

- All end in one function, `binah_regroup_authors(authors text[], lone uuid[])`: lock the authors, compute their pairs, set `workId` and `workRayon` where they differ, answer the works left and joined; the caller refreshes those with `binah_refresh_work_stock`.
- It regroups every printing of the author: simplest, and right after an undo. Dev data: six books at most by one author. A collection or a publisher typed as the author (« Hachette ») shares one key and regroups all its books: criterion 13 bounds it at 500 printings. Over the bound, regroup only the keys the write touches and their partners, before and after; the lock stays the author's.
- An alias deleted with its book by the cascade finds no book to read: it does nothing, the book's own trigger regroups the author.
- A seller's first link (a `SELLER` alias, one voucher) regroups its author and changes nothing.
- Authors are joined from `unnest`, never `= ANY` (15-11's lesson on large batches).

### The migration on a live database

- **No column is added or computed again** (`binah_work_author` and `binah_work_key` do not change), so no table is rewritten and the pairs' migration (`20261231213200`) **never blocks readers**. 15-11's migration blocks them about 12 s for 20 000 books; this one does not. `20261231213100` adds two columns and fills them in one transaction: reads of `BookRequest` and `BookTitleAliasVoucher` wait for its two updates (review round 3).
- **The enum value alone first**: `ALTER TYPE … ADD VALUE` cannot be used in the transaction that adds it, so `OWNER` has its own migration, before this one.
- `SET LOCAL lock_timeout = '5s'`, then, one statement each, in this order, all `IN EXCLUSIVE MODE`: `"BookEdition"`, `"Listing"`, `"Store"`, `"Book"`, `"BookTitleAlias"`, `"BookTitleAliasVoucher"`.
  - `EXCLUSIVE` and not `SHARE ROW EXCLUSIVE`: only the former waits for `SELECT … FOR UPDATE / FOR SHARE / FOR KEY SHARE` (table lock `ROW SHARE`), which a write takes before it writes. So no write that locked under the old key is still running when the key changes. Plain reads (`ACCESS SHARE`) pass.
  - 15-11's order (`Listing`, `Store`, `Book`) is kept, with `BookEdition` **before** them: every write takes the edition, then its copies (`lockLeftEdition`, `resolveBook`, the title job). After `Book`, an edit holding its edition and waiting for its copy would be a sure deadlock with the migration.
  - What can still cross: a seller's write between its shop and its edition, or a publish between its book and its copy. Postgres then cancels that write (run again by the app) or the whole migration, never a part of it.
- A migration cancelled, or a long transaction in the way after 5 s, applies nothing: `prisma migrate resolve --rolled-back`, then deploy again.
- The code of 15-13 runs unchanged on the migrated database: it groups by `workId` already; only the new words are missing. It never meets an `OWNER` row, which only 15-16's code writes.
- **Rollback**: the triggers and functions go, 15-11's bodies come back, the authors that had a pair are regrouped with them and refreshed. Lossless for the pairs: derived data. The `OWNER` aliases, if 15-16 wrote any, become `CATALOGUE_MATCH`, since the old client does not know the value: the owner's own links are lost, the removals stay. The enum value stays (harmless). The editions queued stay queued. Requests opened again stay open.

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
- **The writes** (criterion 13), in a file of their own run alone, `test/works-speed.e2e-spec.ts` (review round 2: beside another group of files the 200 ms failed with no change of the code): 500 printings under one author's name, 20 of them with an alias; twenty publishes of a new title, median under 200 ms; ten holds at once on ten of its books, all done within 1 s. The numbers of the starting commit are written beside.

### The one-time queue

Every `fr` or `en` edition with an ISBN and `titleLinksStatus` null, rather than queuing the author's other editions each time a printing is created:

- one statement, once, and no new work or lock in a seller's publish. Sellers' editions already queue themselves (`queueTitleLinks`);
- the link is then stored before the other title arrives, and `NONE` is looked up again after 30 days: both cases are covered;
- about 200 editions in dev, two every two minutes: some 3 h 30, within the job's half of Open Library's 15 requests a minute. Sellers' editions are not starved: the job takes turns between proposers, the catalogue being one of them.

### The split

| Story | Holds | Mode |
|---|---|---|
| **15-12** | the pairs, the undo; search, live search, page, addresses, requests (card, criterion 1) | `STRICT` |
| **15-16** | the owner's link, a removal lifted | `STRICT`, right after 15-12 |
| **15-14** | home, idle search shelves, « Du même rayon », « Pour vous », « Demandes », sitemap, the cover in the title's language (card, criterion 2) | `STANDARD`, after 15-12 |
| **15-15** | the copy's language in the cart, the kept books and the order (card, criterion 3) | `STANDARD`, any time after 15-11 |

One review could not hold them all: a lock key and triggers, five read-only surfaces, and a column on the order. 15-12 is safe alone: the home and the shelves show two cards for a pair, as they do today for « Deep Work ». 15-15 depends on neither and is worth doing early: each order placed before it has no language for good.

Decided for them, so nobody decides it again:

- **15-14**
  - `bookCards` reads `WorkStockSummary` (`scope = '*'`) and `workHead`, the row and the title the search uses: the same price and shops as the page.
  - « Nouveautés » are dated by the work's newest copy. The idle shelves count distinct buyers over the work, and date it by its **first** copy: a first French copy does not make an old book new.
  - « Pour vous » excludes works, not printings; the week's list held per reader keeps its printing ids and is compared by work. Authors by `workAuthor`.
  - The home's example is a copy: it keeps its own title.
  - Sitemap: canonical addresses only, dated by the whole work.
  - The card's picture: the cheapest copy that has a cover in the title's language, else today's rule. One place for all surfaces, the search included; measured by the p95 test.
- **15-15** (a first sketch: its own `spec.md` decides, on its branch)
  - `CopyFact` and `ListingCopyDto` gain `language`, the copy's printing's. The cart and the kept books read it live.
  - `OrderItem.language`, nullable, frozen when the order is placed.
  - **Past orders are not filled in**: a copy's language may have been corrected since, and an order is a record. Without a language, nothing is written.
  - Always shown, in one language too. Shown to the seller on the parcel, so the right copy leaves the shop.

### Size

The owner's link was cut out on 31/12 (orchestrator's choice; the feature itself is the owner's): it is **15-16**, right after this story. 15-12 keeps all the database needs, so that 15-16 has **no migration**:

- the enum value `OWNER`, its rank `0` in `binah_title_pairs`, its rows in the triggers' filter, its fate in the rollback; and `aliasIsLive`, `aliasIsFull`, the only TypeScript that weighs a source;
- nothing here writes an `OWNER` alias. The tests write one by hand to prove its rank;
- the journal needs none either: `AuditEntry.action` is a text (CHECK `AuditEntry_action_code`, capitals and `_`), not an enum. `TITLE_ALIAS_ADDED` is only added to the two lists of kinds, by 15-16;
- the table's other CHECKs pass: `sourceRef` is asked of the three open sources only.

The rest is not cut: a pair without its undo, its requests or its words would mislead a buyer.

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

- Decision (owner, 2026-12-31): a found request opens again when the link is removed and its answer was not of its own book.
- Decision (owner, 2026-12-31): the message to the reader names the copy's title and language. Requests still match across the two languages, a school's too.
- Assumption (unconfirmed): an open source replaces a pair made by two shops; otherwise the link that became sure first wins.
- Assumption (unconfirmed): the bounds of criterion 13 for the writes (500 printings, 200 ms, 1 s).
- Assumption (unconfirmed): two different shops are enough to join two titles (15-11's plan), and the pair stays after they withdraw their copies or clear the field.
- Assumption (unconfirmed): an author's name spelled differently in the two languages keeps two books, even with a sure link: a known limit.
- Assumption (unconfirmed): only French and English titles are paired.
- Assumption (unconfirmed): one partner per title. « Boy! » stays a second result beside « Houseboy ».
- Assumption (unconfirmed): two titles with different numbers, or a volume's number in only one of them, are never joined.
- Assumption (unconfirmed): the title shown is always one of a printing Binah has. A title known only from a source is said in the line, not used as the title.
- Assumption (unconfirmed): a request for one title is answered by the other language, as 15-11 does.
- Assumption (unconfirmed): a found request that has its own book's copy stays found after an undo. The removal sends no message; a request opened again sends one when it is found again.
- Assumption (unconfirmed): every French or English edition of the catalogue with an ISBN is queued once for 15-05's lookup (« The one-time queue »).
- Assumption (unconfirmed): the split, 15-15 beside 15-12; the owner's link cut out as 15-16 (orchestrator, 31/12).

### As built (31/12/2026)

Start commit `34b5b701` (15-13 at `19f0aaf4`, then 15-11 at `2a12a0a4`). Where the code and the spec or this plan differ, the code wins:

- `isWork` does not change: it still compares one printing's key (`namesHeld` reads it, and 15-13's last fixes are in that function). The request's warning asks `isWork`, then `isPrintingOfWork` (new, the pair's other title). `bookJoined`'s `grouped` means « same title key »: once the typed title is one of the request's work, a new printing grouped with it is in that work. `book-resolution.ts` is untouched by this story.
- `releaseClaims` keeps a `SELLER` alias only when a catalogue printing has the title it names, and it is of the same work or two shops vouched across the alias and its reverse. Two vouchers for a title no printing has keep nothing (15-03's removal stands).
- The book page's other titles still hide a link inside one title (15-11); only the pair's other title is added.
- The « why » line is read in `pageItems` (`whyFound`), for works of several printings only.
- The sweep (every ten minutes) reads the offers again under the work's key before it turns a request found (not in the plan): a removal committed between its read and its write would otherwise be undone.
- The lock is keyed on the compared author; a printing whose author names nobody keeps its own id, as before. `setCopyOtherTitle` takes the key of a book the publish already holds (re-entrant).
- `linkNewBook` runs on creation only (15-13): a relabelled printing does not refresh `linkedBookId`. The pair itself is recomputed by the book's trigger.
- A source may now change the case or accents of a printing's title (15-13): titles are compared normalised, never exactly.
- A title typed after a removal is also refused across the two books (`tombstoned` reads the typed title's printings).
- `binah_title_volume` reads « The Book I Read » as volume 1: two books stay apart, the safe side.
- It reads the number **after** the word only: « 1re partie » has no volume, so against « Part 1 » the two stay apart (a missed pair); against a title with no number at all, only a sure link naming both would join them. « part » as an ordinary word before a number is read as a volume (spec, « Known limits »).
- Contract added: `BookCardDto.titleLanguage`, `OfferDto.title`, `BookPageTitleDto.separates`.

Review round 1 (Opus) changed (31/12/2026):

- Migration `20261231213100_title_vouchers_and_found_books`, between the two, additive: `BookTitleAliasVoucher.publishedAt` and `BookRequest.foundBookIds`, with its rollback (run after `20261231213200`'s).
- A voucher is still written when the title is typed (15-03's `standsApart` asks which shops took part). Its vote for a pair is `publishedAt`: set at once on a published copy, else at publication (`vouchPublished`: « Publier » and the studio). The previous code names no column: the default keeps its vouchers voting.
- `createAlias`: an open source lifts a `CATALOGUE_MATCH` row too. The one-time queue also takes the `FOUND` editions whose book has a live catalogue match.
- `withdraw` takes the work's key before it writes.
- A found request records the printings it was found with (`foundBookIds`); each sweep looks again at those with a printing no longer of the request's work, so a pair ended by a source or a correction opens them again. A request found before the migration is recorded with its own printing (review round 2); one found by the previous code during the deploy records none: the sweep leaves it, a removal looks at it.
- The home's « Demande exaucée » reads the offers live, as « Mes demandes » does.
- One request that fails in the sweep is reported and left for the next run.
- The « why » line leaves aside the words the author matches.
- A hidden request keeps its found facts, at an undo and in the sweep: no route unhides one, so this stays a limit.

Limits found while building:

- The studio may still say « un autre livre » for the other title when no printing of it exists yet: the publish makes the printing, then the pair, then answers the request.
- The owner's « Fiche à corriger » twin search (`twinOf`) does not see the pair's other title.
- A hidden request keeps its recorded found facts at an undo.
- The home, « Du même rayon » and « Pour vous » cards give `titleLanguage: null` and no `languages`, as before the story (15-14).

Changed expectations in existing tests (all additions the contract or the index list asks):

| Test | Change | Why |
|---|---|---|
| `home.e2e-spec.ts`, two arrival cards | `titleLanguage: null` | contract; these cards are still one per printing, without `languages` (15-14) |
| `books.e2e-spec.ts`, the offer's shape | `title: null` | contract |
| `search.e2e-spec.ts`, three cards | `titleLanguage: 'fr'` | contract |
| `title-aliases.e2e-spec.ts`, `title-links.e2e-spec.ts`, `otherTitles` | `separates: false` | contract |
| web fixtures | `titleLanguage`, offers' `title`, `separates` | contract |
| `migrations/no-reference-moderation.e2e-spec.ts` | `Book_workAuthor_idx` listed | new index |
| `fixtures/stock-summary.ts` | the recomputation groups by pairs, in TypeScript | the oracle of the new rule |
| `fixtures/forced-deadlock.ts`, `whileWorkKeyHeld` | an optional probe (an alias row) | lock order on aliases |
| the p95 fixture | 400 pairs, the line `pairedTitle` | criterion 13 |

No expectation listed in « Tests that will move » beyond these had to change.

## Targets

### Migration `20261231213000_title_alias_source_owner`

`ALTER TYPE "BookTitleAliasSource" ADD VALUE IF NOT EXISTS 'OWNER'`, alone. `schema.prisma` follows. Rollback: a no-op, said in its file.

### Migration `20261231213200_one_book_two_titles`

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
  - `tombstoned`: also true when a printing of the **typed** title, by the same `workAuthor`, has a removed alias naming this book's title in this book's language; for an open source, on this book, only in the link's own language (« A removal »);
  - `createAlias`: `createdAt` when a source lifts an alias;
  - `aliasIsLive`, `aliasIsFull`: `OWNER`;
  - `removeAlias`: `lockWorks`, then the alias read again `FOR UPDATE`, then the separation on both sides. Answers `separated`, the ids of the printings that leave, for the journal line (`TITLE_ALIAS_REMOVED`, unchanged) and the hook;
  - `bookTitles`: today's exclusion of links inside the work goes; the work's other title shows once, spelled as its oldest printing, `linkedSlug: null`, `separates: true`, `fullWeight: true`, its `id` an alias between the two titles that is not removed, live or not (either direction: the undo is the same);
  - `titleSuggestions`: an alias with neither an open source nor two vouchers, and that names a catalogue book in the list, is not in `own`: the book stays in `catalogue`. The author is compared by `workAuthor`; by `searchAuthor`, as today, when it names nobody.
- `title-links/title-links.job.ts`, `write`: `lockWorks` after the edition's row.
- `search.service.ts`: `found` and `pageItems` (« The words a reader needs »), for an ISBN too; `titleLanguage` from `workHead`. `suggest` follows.
- `in-stock-copies.ts`, `bookOffers`: the printing's `title` and `workKey`. `book-offers-read.ts`: `InStockOffer` gains `title` and `language`. `books.service.ts`: `title` null when the key is the head's.
- `listings/title-alias-removal.controller.ts`: the retry, the hook.
- `listings/titles-separated-hooks.ts` (new), beside `copy-published-hooks.ts`.

### API, `requests` (« Requests after a removal »)

- `answers-of-book.ts` (new): the one rule, and the hook. `requests.module.ts` registers it.
- `reader-requests.service.ts`: `mine`. `seller-requests.service.ts`: `answeredByMe`, `myAnswer`. `request-sweeps.service.ts`: `foundMessage`. No change of contract.

### Contract

- `BookCardDto.titleLanguage: string | null`; `OfferDto.title: string | null`; `BookPageTitleDto.separates: boolean`. `matchedAlias`'s description. Then `pnpm run generate:api`.

### Web

- `components/catalog/languages-line.tsx` (`titleLanguage`), `book-card.tsx`, `components/search/use-live-search.ts`.
- `app/[locale]/(reader)/books/[slug]/page.tsx` (`OffersBar`, « The words a reader needs »), `offer-row.tsx`: title and language on a row that has its own title, even when every copy is in one language; the accessible names; `add-to-cart`'s title.
- `components/catalog/book-titles.tsx`: the confirmation when `separates`.
- Messages fr/en: the spec's table. Components: those already there (shadcn).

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

| # | Criterion | Proof |
|---|---|---|
| 1 | one result, the site's title | `apps/api/test/one-book-two-titles.e2e-spec.ts::criteria 1 and 2` |
| 2 | why this result | `apps/api/test/one-book-two-titles.e2e-spec.ts::criteria 1 and 2`, `apps/web/__tests__/search-listings.test.tsx::story 15-12` |
| 3 | the page and its addresses | `apps/api/test/one-book-two-titles.e2e-spec.ts::criteria 3 and 9`, `apps/web/__tests__/book-page.test.tsx::a copy under the book's other title (story 15-12)` |
| 4 | one shop, then two | `apps/api/test/works.e2e-spec.ts::criterion 4` |
| 5 | never two books in one | `apps/api/test/works.e2e-spec.ts::criterion 5`, `::a removed title refuses the pair in its own language only`, `::the pair ends with a printing deleted`, `::the links of one kind`, `::a book listed after its link` |
| 6 | the undo | `apps/api/test/one-book-two-titles.e2e-spec.ts::criterion 6`, `apps/web/__tests__/book-page.test.tsx::story 15-12: removing the book's own other title` |
| 7 | a late link, and requests | `apps/api/test/one-book-two-titles.e2e-spec.ts::criteria 7 and 15`, `::the sweep reads the copies again under the work's key`, `::review 2 P2-1`, `::review 2 P3-1`, `::review 2 P3-3` |
| 8 | writes that cross | `apps/api/test/works.e2e-spec.ts::criterion 8, twenty rounds`, `::the admin's removal and a seller's other title take the work's key` |
| 9 | one language in stock, filters, the bar | `apps/api/test/one-book-two-titles.e2e-spec.ts::criteria 3 and 9`, `apps/web/__tests__/book-page.test.tsx::every copy under it: the phone bar` |
| 10 | the exact copy | `apps/api/test/checkout.e2e-spec.ts::story 15-12 (criterion 10)` |
| 11 | the studio, a request, the suggestions | `apps/api/test/one-book-two-titles.e2e-spec.ts::criterion 11` (two tests) |
| 12 | the migrations | `apps/api/test/migrations/one-book-two-titles.e2e-spec.ts::joins the pairs already sure`, `::the code of 15-13 writes`, `::does not hold the migration up`, `::run with a plain psql it applies nothing`, `::the columns’ rollback refuses to run`, `::a request found before the migration` |
| 13 | speed, reads and writes | `apps/api/test/works-speed.e2e-spec.ts::criterion 13` (writes, passed); `apps/api/test/search.e2e-spec.ts::p95` (reads: proven by the pull request's CI run; local numbers in `tasks.md`, « Result ») |
| 14 | browser check | done at 390 and 1440 px, `/fr` and `/en`: `tasks.md`, « Result » |
| 15 | the message | `apps/api/test/one-book-two-titles.e2e-spec.ts::criteria 7 and 15`, `::criterion 15` |

## Situations for the review

Checkpoint A:
1. Can one shop alone make a pair: two copies, both sides of the link, a claim dropped then typed again, its own sheet for the other book?
2. Can one shop alone break a pair, or take a title's only place?
3. An undo, then every way back in: the source again, two shops, the reverse title, another spelling, a new printing, a title corrected.
4. Every write of an alias or a voucher holds the author's key first; every write of a `Book` still does.
5. A pair whose oldest printing is deleted; the same deletion while the link is being written.
6. The old code on the new database; the rollback, with an `OWNER` row; a stock write, an edit and a publish under way during the migration.
7. The order of the links: two shops then a source, a source then two shops, an old one-shop title lifted by a source, a book listed after its link.
8. An undo on a request answered by both titles, by the other one only, past its 60 days, hidden, with « moi aussi » readers, at the instant a shop answers it.

Checkpoint B:
9. The « why » line: by title, author, ISBN, publisher, a typo; when both titles match (« boy »); under a language filter.
10. The price and the shops of the card, the live search and the page agree, for each filter.
11. A reader on `/fr` who buys the English copy: what the row, the cart and the order say.
12. A request found by the other title, then an undo.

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
- [x] 5. A request found in the other language. The message names the copy's title and language: criterion 15 (16 before the cut). The Meta template does not change (its first variable gains words).
- [x] 6. Translated author names. Known limit.
- [x] 7. Volumes. Rule 5 and `binah_title_volume`; the older rule on numbers stays for « 2 » against « 3 » without a word before.
- [x] 8. Late printings. Every French or English edition with an ISBN is queued once: « The one-time queue » says why.
- [x] 9. « For good ». Rule 4 looks at the other title's language only; the removal is written on both books; what remains is a known limit (both books deleted, a title corrected).

**P3**

- [x] Criterion 4: a third shop's copy on each side.
- [x] Criterion 11: « as `CATALOGUE`, never as `ALIAS` »; the list compares `workAuthor`.
- [x] Criterion 13: 100 ms on a quiet machine, a rise above 10 ms explained; the writes measured on 500 printings of one author's name.
- [x] Criterion 8: an author corrected (the owner's link: now 15-16).
- [x] The assumption about 15-13: « What 15-12 changes in 15-13 ».
- [x] `removeIfOrphan` keeps an emptied « Houseboy »: wanted, in the edge cases.
- [x] JSON-LD: `fullWeight: true` on the `separates` entry, criterion 3.

**The decisions of 31/12**

- [x] A. Requests opened again; the message's words.
- [x] B. The owner's link: decision 6 amended in the epic's index; moved to 15-16 on 31/12.
- [~] B, « a seller gets 403 ». An admin route answers **404** to anyone but a confirmed admin (`RolesGuard`, story 10-07; `title-aliases.e2e-spec.ts` checks it for a seller on the removal). 403 is for an admin without the second factor. Criterion 6 says so, and 15-16's.

### Round 1 — FAIL (Opus)

**P1**

- [x] P1-1. `createAlias` lifts only a `SELLER` row: a shop's title first, the reverse is `CATALOGUE_MATCH` and an open source's answer is lost. Lift `CATALOGUE_MATCH` too, one test per side; queue again the editions already `FOUND` beside such a row. Tests: `apps/api/test/works.e2e-spec.ts::review P1-1` (the English side seen failing; the French side already passed, its row being `SELLER`), `apps/api/test/migrations/one-book-two-titles.e2e-spec.ts::joins the pairs already sure` (edition 8 queued).
- [x] P1-2. A removed title on a German printing refuses the French/English pair for ever (`refused`). Only a French or English printing, naming the other language, refuses; same in `recomputedPairs`; both effects tested. Tests: `apps/api/test/works.e2e-spec.ts::review P1-2`, `apps/api/test/one-book-two-titles.e2e-spec.ts::review P1-2` (both seen failing). `removeAlias` answers no separation for a third language.

**P2**

- [x] P2-1. A withdrawn sold-out copy releases its claims without the author's key. Test: `apps/api/test/works.e2e-spec.ts::review P2-1` (seen failing).
- [x] P2-2. After a removal the home still says « Demande exaucée » for a request past 60 days: the home applies the live rule of « Mes demandes ». Test: `apps/api/test/one-book-two-titles.e2e-spec.ts::criteria 7 and 15` (seen failing).
- [x] P2-3. A pair ended without the admin leaves its requests found with nothing to show: the sweep reopens a found request only when the book it was found with left its work, never for a copy sold. Tests: `apps/api/test/one-book-two-titles.e2e-spec.ts::review P2-3` (a title corrected; a source takes the place; both seen failing).
- [x] P2-4. A draft counts as a shop's vote: it vouches for nothing, the vote is written at publication, on every path. Tests: `apps/api/test/works.e2e-spec.ts::review P2-4` (three paths, seen failing), `apps/api/test/migrations/one-book-two-titles.e2e-spec.ts::a title a shop typed on a draft only is no vote`. `two shop-made printings of a pair` now pairs its two drafts by an open source: a draft no longer vouches.
- [x] P2-5. Tests that redden when the code breaks: `separateTitles`; `releaseClaims` « same work » and « two shops »; the hook's fallback to the request's own answers; the retry around the removal; every open request listed; web: the cart title on the row and in the phone bar, the cover title, the live search's `titleLanguage`. Tests: `apps/api/test/works.e2e-spec.ts::review P2-5` (two), `apps/api/test/one-book-two-titles.e2e-spec.ts::review P2-5` (four), `apps/web/__tests__/book-page.test.tsx` (two), `live-search.test.tsx::story 15-12`; each seen failing with its line broken.

**P3**

- [x] P3-1. Three pairs in the search equivalence suite. `apps/api/test/search.e2e-spec.ts` (added cases, nothing to see failing).
- [x] P3-2. « houseboy oyono » says why (the words the author matches are left aside). Test: `apps/api/test/one-book-two-titles.e2e-spec.ts::review P3-2` (seen failing).
- [x] P3-3. Volumes: a thousands separator; « vol » as the first word is no volume. The owner's link skipping the volume rule: 15-16's spec. Test: `apps/api/test/works.e2e-spec.ts::criterion 5` (new rows seen failing).
- [x] P3-4. Volumes: « partie » / « part »; every volume number compared. Test: `apps/api/test/works.e2e-spec.ts::criterion 5` (new rows seen failing).
- [x] P3-5. One failing request does not stop the sweep. Test: `apps/api/test/one-book-two-titles.e2e-spec.ts::review P3-5` (seen failing).
- [x] P3-6. The sweep runs every ten minutes, not hourly: the test's name and this plan's two lines.
- [x] P3-7. A hidden request keeps its found facts: known limit unless a request can be unhidden. No route unhides one (`request-moderation.service.ts` only hides).

### Round 2 — PASS (Opus, on the fixes, at 67b0cd12, 31/12/2026)

- [x] P2-1 `src/requests/answers-of-book.ts:36` — the owner's removal of a link reopens requests their own book had answered (copy sold since), and a second message goes out (reproduced) — fix: `AND (cardinality(r."foundBookIds") = 0 OR ${FOUND_WITH_ANOTHER_WORK})`; the spec's sentence changes with it; the scenario becomes a test. Fixed: the removal looks only at requests found with a printing no longer of their work, or with none recorded; requests found before the migration are recorded with their own printing (`20261231213100`), so none of them has none. Spec's sentence corrected. Tests: `apps/api/test/one-book-two-titles.e2e-spec.ts::review 2 P2-1`, `apps/api/test/migrations/one-book-two-titles.e2e-spec.ts::a request found before the migration` (both seen failing).
- [x] P2-2 `prisma/rollbacks/20261231213100_*.down.sql` — run after `20261231213200`'s rollback was refused, it drops `publishedAt` while the pair functions still read it: no named book can be created (reproduced) — fix: a `DO` block that raises while `public.binah_title_pairs(text[])` exists, and a test. Fixed: the rollback raises while `binah_title_pairs` exists. Test: `apps/api/test/migrations/one-book-two-titles.e2e-spec.ts::the columns’ rollback refuses to run` (seen failing).
- [x] P2-3 `src/catalog/title-aliases/title-aliases.ts:335` — removing `lockWorks` in `vouchPublished` keeps every test green — fix: a `whileWorkKeyHeld` test on a draft of quantity 0, probing the voucher row. Test: `apps/api/test/works.e2e-spec.ts::review 2 P2-3` (seen failing with `lockWorks` removed from `vouchPublished`).
- [x] P3-1 a request found with both titles, the right copy sold, then the pair ends by itself: reopened — fix: reopen only when no found printing is still of the work. Fixed: a request reopens only when no printing it was found with is still of its work. Test: `apps/api/test/one-book-two-titles.e2e-spec.ts::review 2 P3-1` (the removal and a title corrected, both seen failing).
- [x] P3-2 a pair that ends and comes back: a second message about the same copy — known limit, to write. Known limit, written in `spec.md`.
- [x] P3-3 `src/requests/home-read.ts:33` — the latest found request sold out hides an older one that still has a copy — fix: the latest one that still has an offer. Fixed: the latest found request that still has an offer. Test: `apps/api/test/one-book-two-titles.e2e-spec.ts::review 2 P3-3` (seen failing).
- [x] P3-4 volume words: « part » and the ordinals (« 1re partie » / « Part 1 ») misread, always on the side of a missed pair — known limit, to write beside « The Book I Read ». Known limit, written in `spec.md` and beside « The Book I Read ». Not only a missed pair: against a title with no number at all, a sure link would still join « 1re partie ».
- [x] P3-5 the deploy window: a draft published by the old code after the migration has no vote — fix: a one-off `UPDATE` in the deploy note (`## Human to-do`). Written: the one-off `UPDATE` in `tasks.md`, « Human to-do ».
- [x] P3-6 breaks no test catches: `releaseClaims` counting draft votes (`title-aliases.ts:364`), a removal in a third language announcing a separation (`:453`), the sweep without its keys or its second check (`request-sweeps.service.ts:150`, `:152`) — fix: one test each. One test each: `apps/api/test/works.e2e-spec.ts::review 2 P3-6` (draft votes), `apps/api/test/one-book-two-titles.e2e-spec.ts::review 2 P3-6` (third language; the sweep's keys and second check), each seen failing with its line broken.
- [x] Criterion 13: about 14 ms more on 126 (11 %), 38 ms under load; 200 ms fails on a busy machine without a regression — fix: the test runs alone, as the p95 test does, limit unchanged. Done: the test is `apps/api/test/works-speed.e2e-spec.ts`, run alone by the `test` script after `search.e2e-spec.ts`; 200 ms and 1 s unchanged.

### Round 3 — PASS (Opus, changes since round 2 at 984fbc8c, 31/12/2026)

No P0, P1 or P2.

- [x] Speed (criterion 13), the slow six-word searches: `whyFound` (`src/catalog/search.service.ts`) wrote every one-letter-typo pattern as its own `LIKE` and parameter, three times, and Postgres spent the extra time planning. Measured on `sixWords` #0: 633 parameters without the story, 1 170 with it, 651 patched; planning min 13.6 / 17.2 / 12.8 ms; whole call median 45.8 / 58.8 / 44.2 ms; buffers 1 648 / 1 654 / 1 654, no disk read. 3 664 answers compared with the patch, 0 differ. The cut planned in « Speed » (the « why » read restricted to works whose two keys differ) was measured and does not help. Fix: one array per word (`LIKE ANY`), and a `CASE` the planner does not estimate. Test: `apps/api/test/search.e2e-spec.ts::the « why » line’s word rule` (seen failing with the helper broken).
- [x] P3-1: a request found by the previous code during the deploy window records no printing (`foundBookIds` empty), so removing a link could open it again. Fix: a one-off `UPDATE` in the deploy note (`tasks.md`, « Human to-do »), with its trade-off; not run on the dev database.
- [x] P3-2: the header of `20261231213100` and the deploy note say readers pass; reads of `BookRequest` and `BookTitleAliasVoucher` wait for its two updates. Fix: the words, in the header, the deploy note and « The migration on a live database ».
- [x] P3-3: `src/requests/home-read.ts` reads the found requests one by one with no bound. Fixed: the twenty latest at most (one read for all their books was not simple: the offers are read per work), the latest one with a copy still first. Test: `apps/api/test/one-book-two-titles.e2e-spec.ts::review 3 P3-3` (seen failing).
