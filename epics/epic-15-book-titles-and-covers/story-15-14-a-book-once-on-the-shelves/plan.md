# Plan — Story 15-14

## Implementation Context

- Execution mode: **`STANDARD`**. Risk: **medium to low**. Reads only: no trigger, no lock, no new write, no money, no access rule, no personal data. What raises it: the cover's order is shared with the search, whose budget is tight, and the week's held list must not be lost. One review, then its P0/P1 fixed.
- **No migration.** `WorkStockSummary` already holds, per book, shops, price, newest copy, rayon, conditions, languages (its `scope` rows) and the cheapest copy; `Book.workId` says the rest. `ReaderWeekPicks`, `ProductView`, the shelf and the orders keep their printing or copy ids. A migration in this diff is a sign something went wrong.
- Starts from 15-16's final code. This plan was written on 31/12/2026 against 15-11's branch (`b74e343c`): line numbers are left out on purpose.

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
| 15-12 | `removeAlias`; 15-16: `linkTitles`: the tests join and separate with them | tests only |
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
| Clearing caches at each join | The site and the API are two processes with their own memory; 60 s is already the promise of these pages. |

### The language of the page

- `GET /v1/home`, `GET /v1/discover`, `GET /v1/me/home` take `?lang=fr|en`, as the search does: `PAGE_LANGUAGES`, else 400. Without it, French, so the old site keeps working on the new API. A parameter and not `Accept-Language`: the address is the key of every shared cache, with no `Vary`.
- The memos (`HomeService`, `DiscoverService`) hold one answer per language: two at most, since the value is validated. The rails are keyed on rayon and language: 14 at most.
- The order of every list is the same in both languages: ties are broken on `workId` or on the **oldest printing's** slug, never on the title shown.
- `Cache-Control` and the site's 60 s do not change. No active clearing (« Joined or separated » in the spec).

### Each list

- **Top shelf**: `titles`, `shown` and `ranked` group on `Book.workId`; the draw is `md5(day || workId)`, the same as today for a book of one printing. `shopsCount > 1` over all copies.
- **`discover`**: `shops` comes from `WorkStockSummary` (`shopsCount`, `rayon`); `sold` counts distinct buyers per `workId`; `first` is the oldest `publishedAt` over the book's printings (same rule, `EVER_PUBLISHED_IN_APPROVED_SHOP`). `b` is the oldest printing (`b."id" = s."workId"`): its slug breaks ties, and the test's `books` condition still reads `b`. Between its two reads a book may join another: no card for its old id, so it leaves the shelf.
- **Rail**: `s."rayon" = head.rayon`; `SAME_RAYON_MAX + 1` read, since a book now takes one place. Left out by `workId`, so `readRail` keeps the id beside each card.
- **« Pour vous »**
  - `HomeBookFact` gains `workId`; its rayon is `workRayon`; its author key is `coalesce("workAuthor", "searchAuthor", '')`, as the live search's authors. The bought and kept books are left out by `workId`.
  - `pickCandidates` reads `WorkStockSummary` (`'*'`, joined to the oldest printing for the author, and to the `en` row): `hasUsed` from `conditionBits` (`conditionMask`), `hasEnglish` from the `en` row, which exists only with a copy in stock. `Candidate.language` becomes `hasEnglish`. Ties on `workId`.
  - `matchPercent` does not change.
- **The held week**: `ReaderWeekPicks.bookIds` keeps the ids it holds; new picks are written as `workId`, which is a printing's id. In the « held picks » block, one more read gives each held id its `workId` of now (a deleted book: none, not showable). `holdWeekPicks` compares by book, drops a second held id of one book, and says `changed` only when a pick leaves or is filled. Cards are looked up by `workId`. After a separation the held id is its own book again: the printing held, or, for a pick made while the two were one, the oldest printing.
- **« Demandes »**: `everListedBy(storeId)` becomes a read in `listings/shelf-history.ts`, `everListedAmong(db, storeId, bookIds)`: of these books, those whose `workId` has a copy the shop published. `requests` gives it the distinct books of the visible requests of the city, then filters on the ids answered: tab, count, green dot. One array parameter; the ids answered are bounded by what the shop has had. `requests` still never reads `Listing`.
- **Sitemap**: rows are the oldest printings (`b."id" = b."workId"`) with a published copy on any printing; the cursor stays their slug. `SitemapEntryDto` gains `addresses: { fr, en }` for books (`workHead` per language, only for the page's rows); `slug` stays, for the cursor and the old site. `updatedAt`: the latest of its printings and their published copies. The shops' entries do not change. `MAX_BOOKS` now counts books.

### Speed (criterion 14)

The measure is written first and run on the starting commit, so both sides are measured by the same code.

- In the p95 test's fixture (`search.e2e-spec.ts`, 20 000 books, 400 pairs, `CI=true`), 20 runs a line, p95: `homeArrivals`, `homeWhole`, `discover`, `rail`, `forYou` (candidates and four cards), `sitemapPage` (1 000 rows). Services called with their memo off.
- Three runs on the starting commit and three on the branch, in the same hour, medians compared, written in `## Result`.
- **A line fails when its median is more than 5 ms above its start** (5 ms: the noise 15-12 measured with). No explanation passes it.
- The search's lines: under 100 ms, and 15-12's rule (more than 10 ms above its start is explained with its `EXPLAIN (ANALYZE, BUFFERS)`). First cut if over: heads read only for books of several printings.
- Expected gain: arrivals, rail, candidates and `discover`'s stock read one row per book instead of every copy. Expected cost: two answers a minute instead of one for the home and the idle shelves.
- The home keeps its 2 s limit and its test of 20 000 copies.

### Assumptions

- From 15-12's plan, not decided again: the summary and `workHead`; newest copy for arrivals, first copy for the idle shelves; distinct buyers; books left out by work; held ids kept; the example keeps its title; canonical addresses only; the cover's rule, the search included.
- Assumption (unconfirmed): only the other language in stock: the title of the site's language, with the picture of the copy on sale and its language written.
- Decision (owner, 2026-12-31): an English cover comes before the photo of a French copy on `/fr` (owner's decision 4: cover first).
- Assumption (unconfirmed): the picture at the top of the book's page follows the same rule as the card; otherwise a tap changes the cover.
- Assumption (unconfirmed): a shop's page stays one card per copy.
- Assumption (unconfirmed): « En anglais » is met by an English copy in stock; the card keeps the title of the site's language.
- Decision (owner, 2026-12-31): the shared pages may be two minutes late after a join or a separation.
- Assumption (unconfirmed): a book may be in two lists of one page (« Les plus demandés » and its rayon), as today.
- Assumption (unconfirmed): 5 ms as the limit on each new line.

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
pnpm --filter @binah/web exec vitest run __tests__/connected-home.test.tsx __tests__/sitemap.test.ts
pnpm run generate:api
heavy pnpm run typecheck
binah-heavy ai-flow verify --story    # once, at the end
```

## Acceptance Traceability

| # | Criterion | Proof (to write) |
|---|---|---|
| 1 | arrivals | `apps/api/test/home.e2e-spec.ts`, `apps/web/__tests__/home.test.tsx` |
| 2 | the top shelf | `apps/api/test/home.e2e-spec.ts` |
| 3 | the idle search's shelves | `apps/api/test/discover.e2e-spec.ts` |
| 4 | « Du même rayon » | `apps/api/test/books.e2e-spec.ts` |
| 5 | « Pour vous » and what the reader has | `apps/api/test/connected-home.e2e-spec.ts`, `apps/api/src/home/picks.rules.spec.ts` |
| 6 | the held week | `apps/api/test/connected-home.e2e-spec.ts`, `apps/api/src/home/picks.rules.spec.ts` |
| 7 | the cover of the title | `apps/api/test/search.e2e-spec.ts`, `books.e2e-spec.ts`, `home.e2e-spec.ts`, `discover.e2e-spec.ts`, `connected-home.e2e-spec.ts` |
| 8 | only the other language in stock | `apps/api/test/home.e2e-spec.ts`, `apps/web/__tests__/connected-home.test.tsx`, `home.test.tsx` |
| 9 | the sitemap | `apps/api/test/sitemap.e2e-spec.ts`, `apps/web/__tests__/sitemap.test.ts` |
| 10 | every card equals the search and the page | `apps/api/test/search.e2e-spec.ts` (equivalence suite) |
| 11 | one cache per language, joined and separated | `apps/api/test/home.e2e-spec.ts`, `discover.e2e-spec.ts`, `books.e2e-spec.ts`, `connected-home.e2e-spec.ts`, `apps/web/__tests__/home-client.test.ts`, `search-shelves.test.tsx` |
| 12 | what stays per copy | `apps/api/test/search.e2e-spec.ts` (`copies`), `home.e2e-spec.ts`, `connected-home.e2e-spec.ts`; the suites of `shelf`, `cart`, `orders`, `reader-requests` unchanged |
| 13 | « Demandes » | `apps/api/test/seller-requests.e2e-spec.ts` |
| 14 | speed | `apps/api/test/search.e2e-spec.ts` (p95), numbers in `tasks.md` |
| 15 | browser check | `tasks.md`, `## Result` |

## Situations for the review

1. A French answer served on `/en`: each memo, the site's cache, the rails.
2. A book bought in one language suggested in the other: by a held pick, by the fill, by « Parce que… ».
3. Two held picks joined, then separated; a held id whose printing was deleted.
4. A shop with both languages: shops, badge, price, on every card.
5. The cover under a filter, on both paths of the search; a title whose language is null.
6. The sitemap's cursor when the oldest printing changes between two pages; a book whose only published copies are on the newer printing.
7. The old site on the new API, and the new site on a cached old answer (no `languages`, no `addresses`).
8. « Demandes » for a shop with thousands of books, and a city with thousands of requests.
