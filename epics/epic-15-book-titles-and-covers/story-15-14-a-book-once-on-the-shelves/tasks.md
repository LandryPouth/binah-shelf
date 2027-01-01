# Tasks — Story 15-14

## Status: done

After 15-12; it does not wait for 15-16. In order; tests first, seen failing; then the named files only. Paths without a prefix are under `apps/api/`. One commit at least per task.

## Pre-Implementation

- [x] Read `spec.md`, `plan.md`, then check every line of « What it relies on » on the final code; write in `## Result` what differs
- [x] Look again for a list of books added since 31/12: `grep -rnE "bookCards|editionCovers|inStockCopyRows|inStockCopyDetails|bookCardsOf" src`; a new one goes in the plan's table

## Implementation

- [x] **1. The measure** (plan, « Speed »): the six new lines in the p95 test; three runs on the starting code, medians in `## Result`, **before any other change**; the sitemap page's start confirms or corrects its 300 ms bound, with the reason
- [x] **2. The card and its cover** (`src/catalog/in-stock-copies.ts`, `book-cards.ts`, `search.service.ts`, `books.service.ts` `picture`)
  - Tests: `test/search.e2e-spec.ts`: criteria 7, 10 (search and page); `test/books.e2e-spec.ts`: criterion 7
  - Run the p95 test: do not go on while a search line is over
- [x] **3. The home, the idle shelves, the rail** (`src/catalog/home.service.ts`, `home.controller.ts`, `discover.service.ts`, `discover-rank.ts`, `discover.controller.ts`, `books.service.ts`)
  - Tests: `test/home.e2e-spec.ts`: criteria 1, 2 (« Houseboy » on the top shelf on `/en`), 7, 8, 11, 12; `test/discover.e2e-spec.ts`: criteria 3, 7, 11; `test/books.e2e-spec.ts`: criteria 4 (with a rail kept from before a join), 11
- [x] **4. « Pour vous »** (`src/catalog/reader-home-read.ts`, `src/catalog/public/index.ts`, `src/home/connected-home.service.ts`, `connected-home.controller.ts`, `picks.rules.ts`)
  - Tests: `src/home/picks.rules.spec.ts`, `test/connected-home.e2e-spec.ts`: criteria 5 (a held pick whose English copy sells out stays), 6, 7, 11, 12
- [x] **5. « Demandes »** (`src/listings/shelf-history.ts`, `src/listings/public/index.ts`, `src/requests/seller-requests.service.ts`)
  - Tests: `test/seller-requests.e2e-spec.ts`: criterion 13
- [x] **6. The sitemap** (`src/catalog/sitemap-books.service.ts`, `src/common/sitemap/sitemap.dto.ts`)
  - Tests: `test/sitemap.e2e-spec.ts`: criterion 9
- [x] **7. Every card against the search and the page**: `test/search.e2e-spec.ts`, criterion 10 for all the lists
- [x] **8. Contract and web**: `pnpm run generate:api`, then `apps/web/`: `lib/{home,discover,connected-home,sitemap}.ts` (home and discover: the 60 s `revalidate` stays, one address per language), `components/home/public-home.tsx`, `components/connected-home/connected-home.tsx`, `app/[locale]/(reader)/page.tsx`, `app/[locale]/(reader)/search/page.tsx`
  - Tests: `__tests__/home-client.test.ts`, `home.test.tsx`, `search-shelves.test.tsx`, `connected-home.test.tsx`, `sitemap.test.ts`: criteria 1, 8, 9, 11, fr and en; an answer without the new fields
- [x] **9. Speed**: three runs on the branch, medians beside those of task 1 (criterion 14)

## Validation

- [x] `heavy pnpm run typecheck`, `pnpm run lint`, `pnpm run lint:deps`
- [x] Browser check with cdt, through `binah-heavy binah-serve`, at 390 and 1440 px, `/fr` and `/en` (criterion 15); servers stopped after
- [x] `binah-heavy ai-flow verify --story`, once, at the end

## Human to-do

None blocks. After the deploy, if a search console is used: send `/sitemap.xml` again, so the old addresses leave sooner.

## Result

Built on start commit `a8cc3295` (develop with 15-11, 15-12, 15-13). Full `verify` green on 01/01/2027 (`2027-01-01T07-56-12-257Z-verify.json`), review round 1 PASS.

**Done.** A book whose printings are one work is one card on the home's arrivals and top shelf, the idle search's shelves, « Du même rayon », « Pour vous », « Parce que vous avez aimé… » and the sitemap, under its title in the page's language, with that language's cover. « Demandes » counts a shop's book under either title. No migration.

**« What it relies on ».** Checked on the final code: no « stop » line failed, and the search for a new list of books found none. Since `b74e343c`, `home/` changed only slightly (connected home's DTO and service).

**Tests.** Targeted API e2e (search, books, home, discover, connected home, sitemap, seller requests), API unit (`home`, `catalog`, `requests`, `common`) and the five web files of task 8.

**Rules broken on purpose**, each turning a test red: the cover's order; the page's picture; the rail's filter and its memo per language; the home's and the shelves' memo per language; the top shelf grouped by work; the shelves' buyers and first copy by work; « Pour vous » excluding by work, its author key, its held week by work, its « En anglais »; « Demandes » across printings; the sitemap one per work; the web's `lang`, languages line and sitemap addresses. Two guards are redundant and alone turn nothing red: the shelves' « two buyers » is held both by the `HAVING` and by the counted number, and the sitemap's « one row per work » both by `b."id" = b."workId"` and by the `EXISTS` on the work (removed together, the tests fail).

**SQL statements** (read, not measured): the home, the shelves and « Demandes » make as many as before, « Pour vous » one more (the works of the held picks). « Demandes » reads the shop's whole published history (review round 1), bounded by what the shop has had, and no longer every book the city asks for.

**Speed (criterion 14).** p95 in ms on 20 000 books and 400 pairs, `CI=true`, medians of three runs, start and branch alternated on one database, machine loaded (load 4.7 to 7.2). Start is `apps/api/src` of `a8cc3295` under the branch's test.

| Line | start | branch |
|---|---|---|
| homeArrivals | 79 | 18 |
| homeWhole | 479 | 444 |
| discover | 338 | 299 |
| rail | 51 | 23 |
| forYou | 123 | 78 |
| sitemapPage | 49 | 109 |
| fiveLettersOrMore | 53 | 56 |
| oneOrTwoLetters | 148 | 131 |
| otherTitles | 59 | 54 |
| sixWords | 66 | 51 |
| threeOrFourLetters | 71 | 44 |
| suggestTwoLetters | 135 | 115 |
| suggestSixWords | 62 | 44 |
| filteredBroad | 146 | 134 |
| wordsInLanguage | 169 | 134 |
| pairedTitle | 48 | 44 |
| sellerEditionsTwoLetters | 38 | 38 |
| sellerEditionsWords | 29 | 23 |
| rayonAlone | 70 | 79 |
| rayonNewest | 83 | 70 |
| cityPriceDesc | 93 | 103 |
| usedInCity | 106 | 100 |
| languageAlone | 60 | 61 |
| languageInCity | 101 | 93 |

No line is above its start by more than the larger of 10 ms and 10 %, except the sitemap page, which has its own bound: 300 ms, confirmed (start 24 to 63 ms over all runs; branch 107 to 183 ms, about twice the start, as it now reads two titles and every printing's date, rebuilt hourly). Several search lines are over 100 ms on both sides: the machine was not quiet, so the 100 ms rule is left to the pull request's CI run.

**Browser check (criterion 15).** 01/01/2027, dev servers on a private seeded database, with « Houseboy » added in a fourth shop and joined by `createAlias`. 390 and 1440 px, `/fr` and `/en`: home signed out, home signed in, idle search, the pair's page, another novel's page with its rail (`/fr`), the shop « Page 237 » (`/fr`). One card per book, under the site's title, with « Français, anglais »; no sideways overflow (measured on each page); no console error on the last page read. The signed-in card was checked by putting the pair first in the demo reader's held week, in that database. 
Review round 1, 01/01/2027, same database: the shop « Page 237 » and another novel's rail (« Le Pauvre Christ de Bomba ») on `/en`, and the pair's own page `/en/books/houseboy`, at 390 and 1440 px. The rail has the pair once, as « Houseboy », « 4 shops », « from 1,500 FCFA », « English, French », with its drawn cover; on the pair's page the rail does not have it. The shop page has one card per copy (9), no title twice, each under its copy's own title, French for its French copies (spec, « What stays one entry per copy »). No page scrolls sideways (`scrollWidth` = viewport on each); no console error; at 1440 px only dev preload warnings.

Seen, not changed: on a phone, a « Pour vous » card cuts « dès 1 500 F · 4 boutiques » before the shops' count (the line is as before this story).

**Open.** The pull request's CI run (the 100 ms lines of criterion 14). On a phone, a « Pour vous » card cuts « dès … · N boutiques »: that line is the same on develop, left as it is.

**Rollback.** Revert the pull request: no migration, no stored data changes.
