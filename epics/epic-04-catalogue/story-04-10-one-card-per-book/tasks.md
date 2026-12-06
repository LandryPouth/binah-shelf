# Tasks — Story 04-10

## Status

planned

## Pre-Implementation

- [x] Story 04-09 merged on `develop`, `develop` merged into the story branch; otherwise stop (branch from `develop` de96fb9, 04-09 in it)
- [x] Boards Recherche*, Main, Accueil-mobile rewritten (repo, commit 7012cb9), approved by the owner on 06/12/2026 as described (the online canvas was left to the coordinator, as asked)

## Implementation

- [x] Failing e2e: criteria 1–4 (cursor walk in every sort)
- [x] Search and suggest grouped by work; facets count books; home arrivals (the example stays one copy, owner's decision); OpenAPI regenerated
- [x] Web: `BookCard` in results, live search, home, « Du même rayon »; « N livres » header
- [ ] p95 test on the CI fixture: green, or the query reworked until it is — **not met**: reworked several times, still over 100 ms for the broad no-word searches (see Result)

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
- Other e2e files that read copies from `/v1/search` (my-books, book-reference-review, shops, seller-listings, listing-photos) now read the book's offers through its page, or the shop's copies, keeping their copy-level assertions.

## Result

- API: `search`, `suggest`, home arrivals and the book page rail answer `BookCardDto` (slug, title, author, photo of the cheapest kept copy then the oldest, `shopsCount`, `minPriceXaf`); totals and facets count books; per-book keyset cursor (`id` + kind tag). New `GET /v1/search/copies` for the shop page. Files: `apps/api/src/catalog/{search.service,search.dto,search-query,search.controller,book-cards,home.service,home.dto,books.service,book-page.dto}.ts`; OpenAPI and client regenerated.
- Web: `components/catalog/book-card.tsx` in the results, the live search (bar and drawer), the home arrivals and « Du même rayon »; header « N livres dans M boutiques » / « N livres · M boutiques »; filter and rayon counts in books (`fr.json`); the shop page reads `shopCopies` and keeps `ListingCard`; « Mon étagère » unchanged.
- Tests: red then green for criteria 1–4 (5 tests failed with the grouping broken, green restored); `stores.e2e-spec.ts` copies tests red without the route (2 failed), green with it; web tests updated to the book card.
- Validation via `heavy`: `pnpm run typecheck` (8/8), `pnpm run lint` (0 errors; warnings in untouched files), `pnpm run lint:deps` (no violation), API e2e and web suites green (web 43 files / 592 tests; the API failures of the first full run fixed, the six files rerun green, 124 tests).
- Browser (`cdt`, e0410.localhost:3210, 1440 and 390): `/search?q=oyono` 7 books « dans 6 boutiques », cards « 3 boutiques · dès 1 500 F », no horizontal overflow, no console error; `/search?rayon=ROMANS` the same at both widths; home arrivals one card per book linking `/books/{slug}`, « Le principe » `?listing=`; live search « ville » (bar at 1440, drawer at 390): one row per book « Eza Boto · 2 boutiques dès 2 500 F », « Voir les 2 livres »; tapping a card at 390 and 1440 opens `/books/une-vie-de-boy` without `listing`, listing its 3 offers; `/stores/page-237` still one card per copy with `?listing=`.
- **Open risk, criterion 9:** the p95 test (CI=true, 20 000 books) fails locally: last run at load 1.6 `rayonAlone` 111 ms (budget 100), `rayonNewest` 90, `cityPriceDesc` 96, the word searches 17–58, suggest 25–45. Grouping per book adds a second aggregation over every matching copy; measured A/B on the same machine: `develop` about 50–65 ms, this branch about 105–125 ms for the broad searches without words. Tried: flags per copy, per-value bit flags, one facet pass, `work_mem` 32 MB, page-only shop counts. Needs a decision: accept a higher budget for browse-without-words searches, or a follow-up (a per-book stock summary kept by the inventory writes).
- The home's 20 000-copy test timed out once in the full parallel suite under load, green alone.

### Rollback Notes

Revert the story's commits. Search, live search, home and the rail go back to one card per copy; `GET /v1/search/copies` disappears with the web that uses it (same revert). No migration, no data change.
