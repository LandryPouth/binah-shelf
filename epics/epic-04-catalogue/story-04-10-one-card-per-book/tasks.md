# Tasks — Story 04-10

## Status

done

## Pre-Implementation

- [x] Story 04-09 merged on `develop`, `develop` merged into the story branch; otherwise stop (branch from `develop` de96fb9, 04-09 in it)
- [x] Boards Recherche*, Main, Accueil-mobile rewritten (repo, commit 7012cb9), approved by the owner on 06/12/2026 as described (the online canvas was left to the coordinator, as asked)

## Implementation

- [x] Failing e2e: criteria 1–4 (cursor walk in every sort)
- [x] Search and suggest grouped by work; facets count books; home arrivals (the example stays one copy, owner's decision); OpenAPI regenerated
- [x] Web: `BookCard` in results, live search, home, « Du même rayon »; « N livres » header
- [x] p95 test on the CI fixture: green with the budgets the owner set on 06/12/2026 (100 ms with words and suggest, 150 ms with no words), `CI=true`, both heavy slots free (see Result)

## Validation

- [x] Commands of `plan.md` green, via `heavy`
- [x] `cdt` at 390 px and 1440 px

## Human to-do

## Decisions

- **Décidé par le propriétaire le 06/12/2026:** the boards rewritten by this story (Recherche, Recherche-mobile, Recherche-live, Recherche-live-mobile, Main) are approved as described: « N boutiques · dès X F » or « 1 boutique · X F », counts in books, no « Autres éditions » split.
- **Décidé par le propriétaire le 06/12/2026:** « Le principe » (the home's example) keeps one copy, linking to `/books/{slug}?listing=<id>`; only the arrivals become book cards. The spec's « the arrivals and the example item become book cards » is read with this decision.
- **Owner rule of 06/12/2026 (shadcn only):** `BookCard` and the changed rows use no native control: a Next `Link` around text and the shared `BookCover`; the live search rows stay the `packages/ui` component.
- A shop's page keeps one card per copy (spec: « Unchanged »), but it read its copies from `GET /v1/search?store=`, which now answers books. It reads a new `GET /v1/search/copies` (the search's words, filters, sorts, pages and cursors, `store` required, no facets). Cursors are tagged per list (`b` books, `c` copies), so neither list takes the other's. Alternative refused: book cards on the shop page (against the spec).
- Counts, « dès » and the photo follow the active filters, computed per book over the copies that pass them; each facet value counts books whose copy of that value passes the other families' filters (conditions and cities as one bit per value, one pass).
- The ISBN split of 04-01 leaves the results: its web heading, messages (`catalogEditions.otherEditions`) and tests go; an ISBN search now has one card (`search-listings.test.tsx::an ISBN search shows its one book`).
- Verify flags two web test files as weakened: `search-listings.test.tsx` lost the four tests of the ISBN « Autres éditions » split (the behaviour leaves the results by this spec; one test now checks an ISBN search shows one card), and `search-page.test.tsx` lost the per-copy assertions (shop line, condition chips, « Neuf » tag) a book card no longer shows; the book's offers carry them on the book page (04-09 tests). Each was replaced by the book card's own assertions (href without `listing`, « N boutiques · dès X F », photo of the cheapest copy).
- **Décidé par le propriétaire le 06/12/2026 (p95 budgets):** the broad searches with **no words** (a rayon alone, a city sorted by price, a rayon by newest…) have a p95 budget of **150 ms** on 20 000 books; every search with words and the live search (suggest) keep **100 ms**. The 06-02 p95 test holds two named budgets (`WITH_WORDS_BUDGET_MS`, `NO_WORDS_BUDGET_MS`); the words/suggest budget is not loosened. A follow-up story in epic 05 keeps a per-book stock summary, maintained by the stock writes, to bring the no-word searches back under 100 ms.
- Review round 1, P3-2: `page_copies` read from "Listing" by the page's book ids (instead of a second scan of `copies`) was measured **slower** (A/B in one process, 60 interleaved runs each on 20 000 books: `rayonAlone` median 88 → 108 ms, `filteredBroad` 52 → 79 ms; the planner hashes the whole of "Listing" for 25 books). Not kept: `page_copies` still reads `copies`. Kept: `newestAt` computed only for the `newest` order, and the search's `shops` counted from `by_store` (`bool_or(kept)` per shop) when the facets are on.
- Other e2e files that read copies from `/v1/search` (my-books, shops, seller-listings, listing-photos) now read the book's offers through its page, or the shop's copies, keeping their copy-level assertions. `book-reference-review.e2e-spec.ts`, adapted here too, left with story 04-08 (merge of `develop`, b1d0aa2).

## Result

- API: `search`, `suggest`, home arrivals and the book page rail answer `BookCardDto` (slug, title, author, photo of the cheapest kept copy then the oldest, `shopsCount`, `minPriceXaf`); totals and facets count books; per-book keyset cursor (`id` + kind tag). New `GET /v1/search/copies` for the shop page. Files: `apps/api/src/catalog/{search.service,search.dto,search-query,search.controller,book-cards,home.service,home.dto,books.service,book-page.dto}.ts`; OpenAPI and client regenerated.
- Web: `components/catalog/book-card.tsx` in the results, the live search (bar and drawer), the home arrivals and « Du même rayon »; header « N livres dans M boutiques » / « N livres · M boutiques »; filter and rayon counts in books (`fr.json`); the shop page reads `shopCopies` and keeps `ListingCard`; « Mon étagère » unchanged.
- Tests: red then green for criteria 1–4 (5 tests failed with the grouping broken, green restored); `stores.e2e-spec.ts` copies tests red without the route (2 failed), green with it; web tests updated to the book card.
- Validation via `heavy`: `pnpm run typecheck` (8/8), `pnpm run lint` (0 errors; warnings in untouched files), `pnpm run lint:deps` (no violation), API e2e and web suites green (web 43 files / 592 tests; the API failures of the first full run fixed, the six files rerun green, 124 tests).
- Browser (`cdt`, e0410.localhost:3210, 1440 and 390): `/search?q=oyono` 7 books « dans 6 boutiques », cards « 3 boutiques · dès 1 500 F », no horizontal overflow, no console error; `/search?rayon=ROMANS` the same at both widths; home arrivals one card per book linking `/books/{slug}`, « Le principe » `?listing=`; live search « ville » (bar at 1440, drawer at 390): one row per book « Eza Boto · 2 boutiques dès 2 500 F », « Voir les 2 livres »; tapping a card at 390 and 1440 opens `/books/une-vie-de-boy` without `listing`, listing its 3 offers; `/stores/page-237` still one card per copy with `?listing=`.
- **Criterion 9 (first pass; settled by the owner's decision of 06/12/2026, see Review round 1):** the p95 test (CI=true, 20 000 books) fails locally: last run at load 1.6 `rayonAlone` 111 ms (budget 100), `rayonNewest` 90, `cityPriceDesc` 96, the word searches 17–58, suggest 25–45. Grouping per book adds a second aggregation over every matching copy; measured A/B on the same machine: `develop` about 50–65 ms, this branch about 105–125 ms for the broad searches without words. Tried: flags per copy, per-value bit flags, one facet pass, `work_mem` 32 MB, page-only shop counts. Needs a decision: accept a higher budget for browse-without-words searches, or a follow-up (a per-book stock summary kept by the inventory writes).
- The home's 20 000-copy test timed out once in the full parallel suite under load, green alone.

### Review round 1 (independent review, 06/12/2026)

- **Merge of `develop` (story 04-08, no reference moderation), b1d0aa2:** one conflict, `apps/api/test/book-reference-review.e2e-spec.ts` (deleted on `develop`, adapted here): deleted, its desk is gone. The other files auto-merged; `develop`'s new my-books/seller-listings assertions already read copies through the book page's offers. `prisma generate`, `generate:api` (no further change), migration `20261206110000_no_reference_moderation` applied to `binah_e0410` and `binah_e0410_test`.
- **P2-1** history pages of the per-copy shape crashed the grid on « Retour »: key renamed `binahSearch:v2`, and `readSaved` keeps only pages whose every item has a `slug` and a numeric `minPriceXaf`. Test `search-listings.test.tsx::pages saved before one card per book (copies, review P2-1) are ignored: page 1, no crash` — **red** on the old code (`RangeError: formatXaf expects a whole number of XAF, received undefined`), green after.
- **P2-2** a book in two shops of one city: `search.e2e-spec.ts::a book in two shops of one city counts once in that city, and once in each shop (review P2-2)` (no filter, `city=DOUALA`, `condition=GOOD`: `cities.DOUALA` 1, each shop 1, `shops` 2, the card « 2 boutiques · dès 2 000 F »). Green on the code; **red** when `by_store` is made to count copies (temporary mutation: `[['Deux Akwa', 2], …]` instead of 1), so it guards the per-book count. It calls the service: the file's HTTP calls sit at the route's 120 a minute (a first HTTP version got 429s).
- **P3-1** an `INVALID_CURSOR` answer (`InvalidCursorError` from `searchListings`) reloads page 1 instead of offering « Réessayer » with the same cursor: `search-listings.test.tsx::a cursor the API refuses (INVALID_CURSOR) reloads page 1 instead of « Réessayer » with it (review P3-1)` (red before: 1 call, the error shown). The live search skips a row without `slug`/numeric `minPriceXaf` (an answer of the old shape): `live-search.test.tsx::an answer of the per-copy shape (cached across the deploy, review P3-1) skips its rows, never crashes` (red before: no listbox, the fetch threw).
- **P3-2** `newestAt` only for the `newest` order (NULL otherwise, the cursor's `createdMs` 0); `shops` from `by_store` with `bool_or(kept)` when the facets are on. `page_copies` unchanged (the Listing-by-book variant measured slower, Decisions). A/B in one process (old and new service on the same 20 000 books, 60 interleaved runs, median / p95 ms): `rayonAlone` 80/94 → 79/98, `rayonNewest` 82/165 → 79/143, `cityPriceDesc` 90/140 → 88/125, `filteredBroad` 36/43 → 36/46, `de` 40/61 → 39/68: same answers (compared), a gain of 1–3 ms median, within the noise.
- **P3-3** home cards: `per_book` groups the narrow `inStockCopyRows()` (`storeId`, no shop details; new in `in-stock-copies.ts`); the cover copy's photo is read through `copyDetails` for the kept books only. `home.e2e-spec.ts` and `books.e2e-spec.ts` green, unchanged.
- **P3-4** `BookCard`: the photo `alt=""`, the « Photo de l’exemplaire » tag `aria-hidden`; `search-page.test.tsx::a book whose cheapest copy has a photo…` asserts the link's accessible name starts with the title and holds no tag text.
- **P3-5** `stores.e2e-spec.ts::a book cursor sent to a shop's copies is refused (INVALID_CURSOR, review P3-5)` (25 books in one shop, each sort; the search goes on with the same cursor).
- **Release note:** the live search's answers are cached up to 30 s; for 30 s after the deploy a reader may get an answer of the old shape: its rows are skipped (P3-1), the authors and the count still show. Accept, or purge the suggest cache at the deploy.
- **p95 (criterion 9, ticked):** `CI=true` runs of `search.e2e-spec.ts`, as CI runs it. Two consecutive runs with both heavy slots free (load 1.8–2.0): **green**, 40/40; no words `rayonAlone` 71 / 82 ms, `rayonNewest` 73 / 74, `cityPriceDesc` 73 / 74 (budget 150); with words 12–40 ms, suggest 13–32 (budget 100). Earlier runs with the other heavy slot busy (another project's suite, load 2.2–3.4) failed on load, not on the query: no words up to 215 ms, `oneOrTwoLetters` 120. Before this round, same machine: `rayonAlone` 108, `rayonNewest` 120, `cityPriceDesc` 97.
- Validation: web `search-listings`, `search-page`, `live-search`, `home`, `book-page` (106 tests) green; API e2e `search`, `stores`, `home`, `books` (78 + p95 skipped) green; `pnpm run typecheck` 8/8.

### CI fix (PR #61, 07/12/2026)

- **Symptom:** CI failed twice on `search.e2e-spec.ts` « ranks the exact title first… » (`search('zebulon pagine')`, line 325) and « every book once across pages and cursors… » (first `service.search`, line 366): 503 `SEARCH_TOO_SLOW` after ~2.3 s, i.e. the service's own `SEARCH_STATEMENT_TIMEOUT_MS` (2 000 ms), not a test override. Not the p95 seed (that test runs after them and `ANALYZE`s), not another file (`fileParallelism: false`).
- **Cause:** on CI the database is new and `search.e2e-spec.ts` is the first file: "Book", "Listing", "Store" were never analysed (`reltuples = -1`, no `pg_statistic`). With every CTE estimated at one row, the planner nested the cover photo's `copyDetails(cover)` subquery under `page × cover` and read it again for each pair: 625 loops, 171 875 index scans of "Listing", 375 000 buffers. Reproduced locally on a fresh database (`TEST_DATABASE_URL=…/binah_e0410ci*_test`, `CI=true`): the walk test failed the same way; `EXPLAIN ANALYZE` captured in that state put 122 of 124 ms in that join, and the first search took 2 315 ms. A warm database never shows it, hence green runs locally.
- **Fix:** the cover's details are a `MATERIALIZED` CTE (`cover_details`, read once, 25 rows whatever the plan), in `pageCtes` (search and suggest) and in `bookCards` (home, « Du même rayon »); the shop page's copies likewise (`page_details`). No budget, timeout or assertion changed.
- **After, fresh database:** first search 27 ms (was 2 315), execution 4.5 ms (was 124), the two tests 258 and 411 ms (CI: 2 370 and 2 296, failed); `search.e2e-spec.ts` 40/40 with `CI=true`. Warm database: p95 no words 75–81 ms, with words 13–40 ms; `search`, `stores`, `home`, `books` 79/79.

### Rollback Notes

Revert the story's commits. Search, live search, home and the rail go back to one card per copy; `GET /v1/search/copies` disappears with the web that uses it (same revert). No migration, no data change.
