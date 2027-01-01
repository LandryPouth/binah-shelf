# Plan — Story 15-14

## Implementation Context

- Execution mode: **`STANDARD`**. Risk: **medium to low**. Reads only: no trigger, no lock, no new write, no money, no access rule, no personal data. What raises it: the cover's order is shared with the search, whose budget is tight, and the week's held list must not be lost. One review, then its P0/P1 fixed.
- **No migration.** `WorkStockSummary` already holds, per book, shops, price, newest copy, rayon, conditions, languages (its `scope` rows) and the cheapest copy; `Book.workId` says the rest. `ReaderWeekPicks`, `ProductView`, the shelf and the orders keep their printing or copy ids. A migration in this diff is a sign something went wrong.
- Starts from 15-12's final code; it does not wait for 15-16. Shared with 15-16: `books.service.ts` and the generated API files, so the second to land merges `develop` first. This plan was written on 31/12/2026 against 15-11's branch (`b74e343c`): line numbers are left out on purpose.

## What it relies on (check each on the final code first)

| From | What | If it is missing |
|---|---|---|
| 15-11 | `WorkStockSummary` (`scope = '*'` and one row per language), its `newestAt` = the newest `Listing.createdAt`, `coverListingId` = the cheapest copy, then oldest, then id | stop: the design rests on it |
| 15-11 | `Book.workId` is the id of the **oldest printing**; `workRayon` | stop |
| 15-11 | `workHead(workId, languages)`, `headOrder` (`catalog/works.ts`); `countedCopiesOf`, `editionCovers(…, 'workId')` (`in-stock-copies.ts`); `pageLanguages`, `toCard`, `toSearchCard` (`search.service.ts`) | adapt the names |
| 15-12 | the two titles of a pair have one `workId`; `workAuthor` is equal on both | stop |
| 15-12 | `BookCardDto.titleLanguage` and `LanguagesLine`'s `titleLanguage` prop: the line shows with one language that is not the title's | criterion 8 needs them |
| 15-12 | it did not touch `home/`, `book-cards.ts`, `discover.service.ts`, `sitemap-books.service.ts` | read its diff there |
| 15-12 | the p95 fixture holds 400 pairs | add them in task 1 |
| 15-12 | `createAlias` from an open source joins, `removeAlias` separates: the tests use them | tests only |
| 15-13 | nothing. `OfferDto.language` (15-11) is enough for the page's picture | |

## Every place that lists books or copies

| Place | Code | Now | Why |
|---|---|---|---|
| Home, arrivals | `catalog/home.service.ts` `latestPerBook` → `book-cards.ts` | **changed** | per printing |
| Home, top shelf | `home.service.ts` `shelfCandidates` | **changed** | per printing |
| Idle search: « Les plus demandés », rayon shelves | `catalog/discover.service.ts` | **changed** | per printing |
| « Du même rayon » | `catalog/books.service.ts` `readRail`, `sameRayon` | **changed** | per printing |
| « Pour vous », « Parce que… » | `catalog/reader-home-read.ts`, `home/connected-home.service.ts`, `home/picks.rules.ts` | **changed** | per printing; may suggest a bought book |
| « Demandes », the shop's own books | `listings/shelf-history.ts`, `requests/seller-requests.service.ts` | **changed** | misses the other title |
| Sitemap | `catalog/sitemap-books.service.ts`, web `lib/sitemap.ts` | **changed** | lists addresses that are not canonical |
| Search, live search | `catalog/search.service.ts` | **cover only** | already per book (15-11, 15-12) |
| Idle search, « Pour « … » » (recent searches) | web `recent-shelves.tsx` | no code | it is the search |
| Book page, picture at the top (and the shared image) | `books.service.ts` `picture` | **changed** | must agree with the card |
| Book page, offers | `bookOffers` | alone | every copy of the book already |
| Canonical and `hreflang` of the page | web `lib/seo.ts`, `addresses` | alone | right since 15-11 |
| Home, the used example | `usedExamples` | alone | it is a copy: its own title and photo (15-12's decision) |
| Home and `/stores`: shops and their counts | `shopsInStock`, `stockPerShop`, `shopArrivals` | alone | they count copies |
| A shop's page | `/v1/search/copies`, web `store-shelf.tsx` | alone | copies: spec, « What stays one entry per copy » (04-10) |
| « Demande exaucée », « Parce que vous avez aimé *X* », shelf tile | `connected-home.service.ts` | alone | they name what the reader asked for, bought or kept |
| « Mon étagère », cart, orders, « Aussi chez » | `catalog-copies.service.ts` | alone | copies |
| « Mes demandes », the sweep | `requests/` | alone | settled by 15-11 and 15-12 |
| Request form's suggestions | web `request-form.tsx` | no code | the live search |
| Studio: ISBN, editions, titles | `isbn-suggestions`, `seller-editions`, `title-aliases` | alone | they pick a precise edition or title |
| « Mes livres », stock, moderation, the owner's « Catalogue » | `listings/`, `inventory/` | alone | copies |
| « Du même auteur » | — | — | does not exist |

## Decisions

### One reader of cards, on the summary

`bookCards` keeps its name and place and reads the summary, not every copy:

1. `kept`: rows of `WorkStockSummary` with `scope = '*'` passing the caller's condition on `s` (`TRUE`, `s."rayon" = …`, `s."workId" = ANY …`), `ORDER BY "newestAt" DESC, "workId" DESC LIMIT n`. Price and shops are the page's by construction: 15-11's equivalence test guards it.
2. `heads`: `workHead(k."workId", [lang])` for each kept row: slug, title, author, language.
3. For the kept books only: `countedCopiesOf`, its languages (`pageLanguages`, moved beside it), `editionCovers`, and `copyDetails` of `coverListingId`.

`BookCardRow` gains `workId` in place of `bookId`, `languages`, `titleLanguage`. The search's card and this one go through the same function for the languages' order and `titleLanguage`.

### The cover follows the title

- `editionCovers` takes the CTE of heads (`workId`, `language`) and orders by `(c."language" IS NOT DISTINCT FROM h."language") DESC`, then price, date, id as today. Its `bookId` form goes: nothing uses it any more.
- In the search, `heads` is one `MATERIALIZED` CTE over `page` (at most 25 rows), read by `pageItems` and `page_covers` in place of today's lateral join: same work, done once. Nothing is added to `ranked`, `matches`, `books` or the facets.
- `BooksService.picture`: the same rule over `offers`, those in the head's language first; `coverCredit` follows the edition chosen. `lib/seo.ts` reads `picture`: no change.
- The fallback photo stays the cheapest copy's: the summary stores that one. The other choice would read every copy again.

### Alternatives refused

| Option | Why not |
|---|---|
| A French cover when only English copies are on sale | Shows a book nobody sells. |
| Removing doubles in TypeScript after the read | Lists too short, and half the shops on the card. |
| Two titles in one answer, chosen by the site | Every card would carry two titles, two addresses, two covers and two orders of languages. |
| Rewriting held picks, views or shelves when titles are joined | A write in the undo's transaction, and nothing to undo it with. |
| One card per book on a shop's page | Undoes 04-10, and hides the used copy behind the new one. |
| Clearing caches at each join | The site and the API are two processes with their own memory; the two minutes hold without it. |
| `no-store` for the home and the idle shelves | One call to the API per view, and error blocks at once with the API down; the owner accepts the older copy (« The two minutes »). |

### The language of the page

- `GET /v1/home`, `GET /v1/discover`, `GET /v1/me/home` take `?lang=fr|en`, as the search does: `PAGE_LANGUAGES`, else 400. Without it, French, so the old site keeps working on the new API. A parameter and not `Accept-Language`: the address is the key of every shared cache, with no `Vary`.
- The memos (`HomeService`, `DiscoverService`) hold one answer per language: two at most, since the value is validated. The rails are keyed on rayon and language: 14 at most.
- The order of every list is the same in both languages: ties are broken on `workId` or on the **oldest printing's** slug, never on the title shown.
- `Cache-Control` does not change. No active clearing.

### The two minutes

Decision (owner, 2026-12-31): the shared pages may be about two minutes late.

Assumption (owner absent, 01/01/2027): the site KEEPS its own cached copy of the home and the idle shelves (`getHome` and `getDiscover` stay on `next.revalidate: 60`, no `no-store`). The owner accepts a home and shelves about two minutes late; the first visitor after a quiet moment may see the older copy once, and an old card still opens a page that answers.

- The API's memo (60 s; both routes skip the rate limit) is held per language.
- The site's copies are keyed on the address asked, which carries `lang`: those of `/fr` and `/en` never mix.
- « Du même rayon » is already within 60 s: the book page is not cached.
- The sitemap keeps its two layers of an hour: within about two hours.

### Each list

- **Top shelf**: `titles`, `shown` and `ranked` group on `Book.workId`; the draw is `md5(day || workId)`, the same as today for a book of one printing. `shopsCount > 1` over all copies. The title and slug shown are `workHead`'s in the page's language, not those of the printing the copy is on (`b."id" = p."bookId"` today).
- **`discover`**: `shops` comes from `WorkStockSummary` (`shopsCount`, `rayon`); `sold` counts distinct buyers per `workId`; `first` is the oldest `publishedAt` over the book's printings (same rule, `EVER_PUBLISHED_IN_APPROVED_SHOP`). `b` is the oldest printing (`b."id" = s."workId"`): its slug breaks ties, and the test's `books` condition still reads `b`. Between its two reads a book may join another: no card for its old id, so it leaves the shelf.
- **Rail**: `s."rayon" = head.rayon`; `SAME_RAYON_MAX + 1` read, since a book now takes one place. Left out by `workId`, so `readRail` keeps the id beside each card, **and** by the slugs of the page's printings (today's filter stays: a rail kept from before a join still holds the other printing under its old `workId`).
- **« Pour vous »**
  - `HomeBookFact` gains `workId`; its rayon is `workRayon`; its author key is `coalesce("workAuthor", "searchAuthor", '')`, as the live search's authors. The bought and kept books are left out by `workId`.
  - `pickCandidates` reads `WorkStockSummary` (`'*'`, joined to the oldest printing for the author, and to the `en` row): `hasUsed` from `conditionBits` (`conditionMask`), `hasEnglish` from the `en` row, which exists only with a copy in stock. `Candidate.language` becomes `hasEnglish`. Ties on `workId`.
  - `matchPercent` does not change.
  - A held pick is not checked against the tastes again: « En anglais » decides what enters the list, `showable` stays « in stock, not kept or bought ».
- **The held week**: `ReaderWeekPicks.bookIds` keeps the ids it holds; new picks are written as `workId`, which is a printing's id. In the « held picks » block, one more read gives each held id its `workId` of now (a deleted book: none, not showable). `holdWeekPicks` compares by book, drops a second held id of one book, and says `changed` only when a pick leaves or is filled. Cards are looked up by `workId`. After a separation the held id is its own book again: the printing held, or, for a pick made while the two were one, the oldest printing.
- **« Demandes »**: `everListedBy(storeId)` becomes a read in `listings/shelf-history.ts`, `everListedAmong(db, storeId, bookIds)`: of these books, those whose `workId` has a copy the shop published. `requests` gives it the distinct books of the visible requests of the city, then filters on the ids answered: tab, count, green dot. One array parameter; the ids answered are bounded by what the shop has had. `requests` still never reads `Listing`.
- **Sitemap**: rows are the oldest printings (`b."id" = b."workId"`) with a published copy on any printing; the cursor stays their slug. `SitemapEntryDto` gains `addresses: { fr, en }` for books (`workHead` per language, only for the page's rows); `slug` stays, for the cursor and the old site. `updatedAt`: the latest of its printings and their published copies. The shops' entries do not change. `MAX_BOOKS` now counts books.

### Speed (criterion 14)

The measure is written first and run on the starting commit, so both sides are measured by the same code.

- In the p95 test's fixture (`search.e2e-spec.ts`, 20 000 books, 400 pairs, `CI=true`), 20 runs a line, p95: `homeArrivals`, `homeWhole`, `discover`, `rail`, `forYou` (candidates and four cards), `sitemapPage` (1 000 rows). Services called with their memo off.
- Three runs on the starting commit and three on the branch, in the same hour, medians compared, written in `## Result`.
- **A new line fails when its median is above its start by more than the larger of 10 ms and 10 %.** The `EXPLAIN (ANALYZE, BUFFERS)` of a miss goes in `## Result`; it explains, it does not pass the line: the reviewer decides.
- **The sitemap page is judged on a bound of its own, 300 ms**, not on that rule: it does more by design (two titles per row, a date over every printing) and is rebuilt hourly. 300 ms is a guess: task 1 measures its start first, and confirms or corrects the bound from that number, with the reason, in `## Result`, before any other change.
- The search's lines: under 100 ms on a quiet machine, and 15-12's rule (more than 10 ms above its start is explained with its `EXPLAIN (ANALYZE, BUFFERS)`). First cut if over: heads read only for books of several printings.
- Expected gain: arrivals, rail, candidates and `discover`'s stock read one row per book instead of every copy. Expected cost: two answers a minute instead of one for the home and the idle shelves.
- The home keeps its 2 s limit and its test of 20 000 copies.

### Assumptions

- From 15-12's plan, not decided again: the summary and `workHead`; newest copy for arrivals, first copy for the idle shelves; distinct buyers; books left out by work; held ids kept; the example keeps its title; canonical addresses only; the cover's rule, the search included.
- Assumption (unconfirmed): only the other language in stock: the title of the site's language, with the picture of the copy on sale and its language written.
- Decision (owner, 2026-12-31): an English cover comes before the photo of a French copy on `/fr` (owner's decision 4: cover first).
- Assumption (unconfirmed): the picture at the top of the book's page follows the same rule as the card; otherwise a tap changes the cover.
- Assumption (unconfirmed): a shop's page stays one card per copy.
- Assumption (unconfirmed): « En anglais » is met by an English copy in stock when the pick is made; a held pick is not checked again; the card keeps the title of the site's language.
- Decision (owner, 2026-12-31): the shared pages may be two minutes late after a join or a separation.
- Assumption (owner absent, 01/01/2027): the site keeps its 60 s copy of the home and the idle shelves (« The two minutes »).
- Assumption (unconfirmed): a book may be in two lists of one page (« Les plus demandés » and its rayon), as today.
- Assumption (unconfirmed): the larger of 10 ms and 10 % as the limit on each new line, and 300 ms for the sitemap page until its start is measured.

### While building (01/01/2027)

- « Du même rayon » leaves the page's book out by its printings' slugs only, not also by `workId`: every card's slug is one of those printings', so the second filter would never act (criterion 4, tested with a rail kept from before the join).
- `everListedBy` is replaced by `everListedBooks(db, storeId)`: every printing of the works the shop has published, in one statement (review round 1: it replaces `everListedAmong` and the read of the city's requested books).
- `inStockCopyRows` had no caller left: removed.
- The candidate pool's `excludedBookIds` keeps its name; it now holds work ids.
- The web's `getHome(lang, client)` and `getDiscover(lang, client)` take the language first: a forgotten language does not compile.
- Two assertions moved beyond « Tests that will move »: `connected-home.e2e-spec.ts`'s pool test reads the author key from `workAuthor` first (the planned key), and two expected cards of `home.e2e-spec.ts` now carry `languages` and `titleLanguage`.

## Targets

### API

- `catalog/in-stock-copies.ts`: `editionCovers` (heads), `pageLanguages` moved here.
- `catalog/book-cards.ts`: `bookCards(where, limit, lang)`, `BookCardRow`.
- `catalog/search.service.ts`: `heads` in `pageItems`, `pageCtes`, `summaryPath`. `copies()` untouched.
- `catalog/home.service.ts`, `home.controller.ts`; `catalog/discover.service.ts`, `discover-rank.ts` (`workId`), `discover.controller.ts`; `catalog/books.service.ts` (`picture`, the rail).
- `catalog/reader-home-read.ts`: `HomeBookFact.workId`, `worksOf(db, bookIds)`, `pickCandidates`, `bookCardsOf(db, workIds, lang)`; `catalog/public/index.ts`.
- `home/connected-home.service.ts`, `connected-home.controller.ts`, `picks.rules.ts`. `reader-signals.service.ts`: unchanged.
- `listings/shelf-history.ts`, `listings/public/index.ts`, `requests/seller-requests.service.ts`.
- `catalog/sitemap-books.service.ts`, `common/sitemap/sitemap.dto.ts` (a books' entry beside the shops').
- Contract: `lang` on three routes, `addresses` on the books' sitemap entry; the comment on `BookCardDto.languages` (« empty where… ») goes. `pnpm run generate:api`.

### Web

- `lib/home.ts` and `lib/discover.ts` keep their 60 s `revalidate` (« The two minutes ») and ask with `?lang=`.
- `lib/home.ts`, `lib/discover.ts`, `lib/connected-home.ts`: the locale; their callers `components/home/public-home.tsx`, `app/[locale]/(reader)/page.tsx`, `app/[locale]/(reader)/search/page.tsx`.
- `components/connected-home/connected-home.tsx`: `LanguagesLine` in `PickBook` and `SimilarTile`.
- `lib/sitemap.ts`: `inEveryLocale` takes one path per language; an answer without `addresses` uses `slug`.
- No new component and no new message; nothing outside `packages/ui`. If `connectedHome`'s client messages lack `titleAlias`, `lib/client-messages.ts`.

### Not touched

`prisma/`, `cart/`, `orders/`, `shelf/`, `inventory/`, `title-aliases/`, `store-shelf.tsx`.

## Tests that will move, and why

| Test | Becomes | Why |
|---|---|---|
| `picks.rules.spec.ts`, candidates' `language` | `hasEnglish` | the language of a book is now several |
| `sitemap.e2e-spec.ts`, « answers the slug and when it changed, nothing else » | the addresses too, for books | criterion 9 |
| `books.e2e-spec.ts`, `search.e2e-spec.ts`: a cover, when a same-title printing in the page's language has its own | that one | criterion 7 |
| `discover.service.spec.ts`, `home-client.test.ts`, `search-shelves.test.tsx`, `home.test.tsx`: calls | with a language | criterion 11 |
| `home-client.test.ts`, « asks Next to reuse the answer 60 s » | same reuse, the address carries the language | criterion 11 |
| `seller-requests.e2e-spec.ts` | same assertions, one new case | criterion 13 |

Any other test that changes is a bug in the code, not in the test. Fixtures of one printing have `workId = id`: their orders and draws do not move.

## Test Plan

- Criterion 10 is a comparison: for each book in any list, the card against `SearchService`'s and against `findBookPage`, on the catalogue the search's equivalence suite builds.
- Joined and separated with the real functions (`createAlias` from an open source, `removeAlias`), never by writing `workId`.

```bash
binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/home.e2e-spec.ts test/discover.e2e-spec.ts
binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/connected-home.e2e-spec.ts test/sitemap.e2e-spec.ts
CI=true binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/search.e2e-spec.ts -t "p95"
pnpm --filter @binah/api exec vitest run src/home src/catalog
pnpm --filter @binah/web exec vitest run __tests__/connected-home.test.tsx __tests__/sitemap.test.ts __tests__/home-client.test.ts __tests__/home.test.tsx __tests__/search-shelves.test.tsx
pnpm run generate:api
heavy pnpm run typecheck
binah-heavy ai-flow verify --story    # once, at the end
```

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | arrivals | `apps/api/test/home.e2e-spec.ts::criterion 1: the arrivals hold the pair once…`, `::criterion 1: the week counts books…`, `apps/web/__tests__/home.test.tsx::story 15-14, criteria 1 and 11` |
| 2 | the top shelf | `apps/api/test/home.e2e-spec.ts::story 15-14, criterion 2` |
| 3 | the idle search's shelves | `apps/api/test/discover.e2e-spec.ts::criterion 3` (three tests) |
| 4 | « Du même rayon » | `apps/api/test/books.e2e-spec.ts::criterion 4: « Du même rayon » has the pair once…`, `::criteria 4 and 11: a rail kept from before a join…` |
| 5 | « Pour vous » and what the reader has | `apps/api/test/connected-home.e2e-spec.ts::criterion 5` (two tests), `::criteria 5, 7, 8 and 11` |
| 6 | the held week | `apps/api/test/connected-home.e2e-spec.ts::criteria 6 and 12`, `::criterion 6`, `apps/api/src/home/picks.rules.spec.ts::the held week, by book` |
| 7 | the cover of the title | `apps/api/test/search.e2e-spec.ts::the cover follows the language of the title` (three tests), `books.e2e-spec.ts::criterion 7` (two tests), the lists: `home…criterion 1`, `discover…criterion 3`, `books…criterion 4`, `connected-home…criteria 5, 7, 8 and 11`, `search…criterion 10` |
| 8 | only the other language in stock | `apps/api/test/home.e2e-spec.ts::criterion 8`, `apps/web/__tests__/connected-home.test.tsx::one book once: the languages a card says` |
| 9 | the sitemap | `apps/api/test/sitemap.e2e-spec.ts::one entry per book` (two tests), `apps/web/__tests__/sitemap.test.ts::story 15-14, criterion 9` |
| 10 | every card equals the search and the page | `apps/api/test/search.e2e-spec.ts::story 15-14, criterion 10` |
| 11 | one cache per language, joined and separated | `apps/api/test/home.e2e-spec.ts::criterion 11`, `discover.e2e-spec.ts::criterion 11`, `books.e2e-spec.ts::criteria 4 and 11`, `connected-home.e2e-spec.ts::criteria 5, 7, 8 and 11`, `apps/web/__tests__/home-client.test.ts::story 15-14, criteria 8 and 11`, `search-shelves.test.tsx::story 15-14, criterion 11`, `connected-home.test.tsx::story 15-14, criterion 11` |
| 12 | what stays per copy | `apps/api/test/home.e2e-spec.ts::criterion 12` (the example), `connected-home.e2e-spec.ts::criteria 6 and 12`, `connected-home.e2e-spec.ts::criterion 5` (« Parce que » keeps the kept title), the shop page, shelf, cart, orders and reader requests: code not touched |
| 13 | « Demandes » | `apps/api/test/seller-requests.e2e-spec.ts::story 15-14, criterion 13` |
| 14 | speed | `apps/api/test/search.e2e-spec.ts::p95 on 20 000 books`; numbers in `tasks.md`, `## Result` |
| 15 | browser check | `tasks.md`, `## Result` |

## Situations for the review

1. A French answer served on `/en`: each memo, the sitemap's caches, the rails.
2. A book bought in one language suggested in the other: by a held pick, by the fill, by « Parce que… ».
3. Two held picks joined, then separated; a held id whose printing was deleted.
4. A shop with both languages: shops, badge, price, on every card.
5. The cover under a filter, on both paths of the search; a title whose language is null.
6. The sitemap's cursor when the oldest printing changes between two pages; a book whose only published copies are on the newer printing.
7. The old site on the new API, and the new site on a cached old answer (no `languages`, no `addresses`).
8. « Demandes » for a shop with thousands of books, and a city with thousands of requests.

## Review findings

### Spec review

31/12/2026, one independent reviewer, against 15-11's code.

- [x] P1. Criterion 5 (« never after ») contradicted the held week. « En anglais » decides what enters the list; a held pick stays until the week ends.
- [x] P2. A hard 5 ms could not be kept by the sitemap page and was within the machine's noise. The larger of 10 ms and 10 %, the reviewer judging a miss; the sitemap page on its own bound, set from its measured start.
- [x] P2. A rail kept from before a join could list the page's own other title. Left out by `workId` and by the printings' slugs: criterion 4.
- [x] P3. The top shelf's title was still the printing's. Read through `workHead` in the page's language.
- [x] P3. « On the home » for the cover can only be the arrivals: criterion 7.
- [x] P3. Two minutes could not be kept by the site's `revalidate`. `no-store` for the home and the idle shelves; undone on 01/01/2027 (« The two minutes »): the site's copy stays; the sitemap within about two hours.
- [x] P3. The search's 100 ms: « on a quiet machine », as 15-12.
- [x] P3. 15-14 no longer waits for 15-16.

### Round 1 — PASS

- [x] P2. Criterion 15: the shop « Page 237 » and the rail on `/en` were never seen in a browser. Seen at 390 and 1440 px (`tasks.md`, `## Result`).
- [x] P3. « Demandes » made one SQL statement more than before and read every requested book of the city. One read of the shop's history (`everListedBooks`): as many statements as before.
- [x] P3. No test pinned the top shelf's draw by work. Added in `test/home.e2e-spec.ts`, seen red on a draw by the shown copy's shop.
- [x] P3. On a phone a « Pour vous » card cuts « dès … · N boutiques ». The line is not changed by this story: left, written under what is open.
