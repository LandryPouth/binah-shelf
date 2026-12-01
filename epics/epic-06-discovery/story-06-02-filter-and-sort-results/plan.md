# Plan — Story 06-02

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + one migration (book reference fields, `Store.city`, `BookCondition` with five values and the `FAIR` → `ACCEPTABLE` data step, the publisher in the search text);
- `apps/api/src/catalog/{search.service,search.dto,search.controller}.ts` (filters, facets, sort), `apps/api/src/catalog/rayons.ts` (the fixed list);
- `packages/shared` (rayon and condition keys shared with the web, if the web needs the list without the API);
- `apps/api/test/search.e2e-spec.ts` (extended), `apps/api/test/migrations/condition-alignment.e2e-spec.ts` or the equivalent check on the test database;
- `apps/api/prisma/seed.ts`;
- `apps/web/app/(reader)/search/{page,filters,filters-drawer}.tsx`, `apps/web/lib/search.ts` (address ↔ filters);
- `apps/web/__tests__/search-filters.test.tsx`;
- `apps/web/messages/fr.json` (conditions: add `VERY_GOOD`, rename `FAIR`; rayons; filter labels);
- regenerated `apps/api/openapi.json` and `packages/openapi-client/src/schema.ts`.

Search anchors: 06-01's `search.service.ts`; `book.conditions` in `fr.json`; `packages/ui/src/components/{slider,checkbox,toggle-group,overlay,select}.tsx`.

Execution mode: `STRICT` (a migration that changes an enum used by existing rows). Scout pre-step: `no`.

Avoid: identity; the book page (06-03); the bars.

Validation focus:
- the enum migration on existing data (`FAIR` rows), up and down;
- facets computed with the *other* filters applied, from the same query;
- filter validation server-side (the web's state is never trusted);
- address round trip.

## Technical Notes

- Postgres cannot drop an enum value in place: create the new type, convert with a `CASE`, swap, drop the old one, in one migration file. Test it on a database with epic 01's seed before and after.
- Facets: one query per facet family is acceptable at the MVP's size (5 small `GROUP BY` over the filtered set without that family's filter). Measure against 06-01's latency criterion; record the numbers in `## Result`.
- `apps/web/lib/search.ts` owns the mapping between the address and the filter object, with a unit test both ways; the components never read `searchParams` themselves.

## Decisions

- **Five conditions, from the technical brief §5.4**, replacing epic 01's four. The brief is the written source; the mockup's filter shows the same five.
- **One migration for all the reference fields the epic reads.** Stories 06-03 and 06-04 display them without touching the schema, so only this story and 06-06 carry migrations.
- **No delivery or pickup filter** until delivery modes exist (vault rule *ui-no-fake-data*).

- **The rayons, confirmed (01/12/2026).** Seven, a fixed list in code (`Rayon` enum, `SEARCH_FILTERS.rayons`), one per book; « En anglais » is the language filter, so the board's « En anglais » chip is not a rayon chip. The chips use the board's short labels (« Business », « Essais »); the full names title the page.
- **The author gets its own stored column (`searchAuthor`).** Adding the publisher to `searchText` would have broken the 06-01 trick of reading the author as « what follows the title » (ranking and the live search's author rows). A generated column is simpler and removes the ISBN-digit stripping.
- **Facets in one scan.** Five `GROUP BY` measured 112 ms p95 for a rayon alone on 20 000 books (the broadest search). One `GROUPING SETS` pass with `count(*) FILTER (other families)` brings it to 76–79 ms. Facets are computed only for an address (page number); a continued page (`after`) answers `facets: null`.
- **Facet contract.** Each family is counted with every other family's filter applied. Rayons, conditions and cities list every value (0 included). Languages and shops list those of the copies the words match, plus the selected one. The price range is that of the copies every filter except the price leaves, so the slider can widen again.
- **Sort-aware cursor.** The cursor carries its sort and the copy's publication in ms; a cursor made for another sort is `INVALID_CURSOR`. `relevance` is the default and is never written in the address.
- **Validation.** Filters are declared untyped in the DTO and read by `readSearchFilters`, so a repeated single value, an unknown value or an inverted price range is `400 INVALID_FILTER` with a French message, not a coercion. A bracketed field (`store[slug]`) is an unknown field (`VALIDATION_FAILED`). `q` is optional only when a filter is set; the sort alone is not a filter.
- **Intended OpenAPI break** (`api:check` will flag it against develop's `openapi.json`, regenerated in this change):
  - `BookCondition` loses `FAIR` and gains `VERY_GOOD` and `ACCEPTABLE`;
  - `SearchResultsDto.query` becomes nullable (a filter alone);
  - `facets` is added;
  - new query parameters.

  The only client, the web app, is updated in the same change.
- **Desktop filters are a side column, the drawer is the one Overlay (human, 01/12/2026).** A first build gave each family a dropdown pill in a bar (État · 1, Prix, Langue, Ville, Boutique, Trier). The human rejected it on 01/12 (« j'aime pas ce genre de composants, cherche un meilleur moyen d'afficher ») and chose a sticky column left of the results, which is also what the spec described:
  - every family open, in the order État, Prix, Langue, Ville, Boutique, each choice with its facet count;
  - Prix as two fields and the shared Slider;
  - Ville and Boutique show five choices and « Voir plus »;
  - « Tout effacer » at the head while anything is set, « Effacer » per set family;
  - a choice applies at once (a new address, `scroll: false`);
  - above the results: the count, « Trier » and the active filters as chips with ✕.

  The column is a flat panel of the page (a rule on its right edge), not a floating island, so it has no glass. What floats uses the glass utilities: the sort list (`glass-panel`) and the phone's bar (`glass-panel`). The drawer's apply bar does not float: the body scrolls above it on the drawer's opaque surface. On a phone nothing changed: « Filtres » opens the shared `Overlay` (bottom drawer ≤ 700 px), choices are staged, and the live count (`useFilterPreview`, 250 ms pause, aborted on change) asks `/v1/search` page 1 through `/api`. The column starts at the project's one breakpoint (`desktop`, 701 px), where the drawer stops; the results grid fills what the column leaves (`auto-fill`, 176 px minimum).
- **Only the books scroll (human request, 01/12/2026).** « le scroll de la page et du filtre doivent être indépendants. Quand on scroll aussi, les catégories, le titre et les filtres doivent être sticky, juste les livres scrollent. »
  - **Column.** It holds under the nav (`sticky top-[70px]`, `h-[calc(100svh-70px)]`, overflow hidden). Its head (« Filtres », « Tout effacer ») is fixed; the families sit in their own scroll (`overflow-y-auto`, `overscroll-contain`). Scrolling the page never moves the column, and scrolling the column never moves the page.
  - **Head on a computer.** The title, the rayons, the count, « Trier » and the active filters form one head (`ResultsHead`, sticky at 70 px), so only the book grid passes under it. At rest it lies flat on the page. Once a sentinel just above it has gone under the nav (IntersectionObserver, `rootMargin` = −nav height), it floats, so it takes `glass-bar` with its shadow.
  - **Head on a phone.** Only the counts hold, at 60 px, in glass once stuck. The title and rayons would take too much of a small screen. « Filtres » stays in the floating bar at the bottom (board Recherche-mobile), and the drawer is unchanged.
  - **Constant top.** The heights are the top nav's (`h-15` / `desktop:h-[70px]`). The Binah nav does not hide on scroll; it only steps aside once the footer fills the screen, by which point the results are off screen.
  - **Page gutter.** The page takes back the desktop top gutter (`-mt-12`), so at rest the column ends at the screen's foot, not 48 px below it.
- **The dev database stays unmigrated until merge.** The browser check runs the API against `binah_e06e_test`. Migrating the shared dev DB would remove `FAIR` under the main checkout's develop server.

## Test Plan

- TDD for the filter validation and the facet counts (e2e on the test database, failing first).
- Migration test: run it on epic 01's data, assert the converted rows.
- Web: Vitest for the address mapping and the drawer count; `cdt` at 390 and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | migration keeps every row | `apps/api/test/migrations/condition-alignment.e2e-spec.ts::FAIR becomes ACCEPTABLE, defaults set` |
| 2 | filters and facets | `apps/api/test/search.e2e-spec.ts::conditions and price filter, facets keep the other filters` |
| 3 | rayon without q | `apps/api/test/search.e2e-spec.ts::rayon alone, nothing at all refused` |
| 4 | invalid filters | `apps/api/test/search.e2e-spec.ts::unknown condition and inverted price range refused` |
| 5 | sort | `apps/api/test/search.e2e-spec.ts::price-asc across pages` |
| 6 | address round trip | `apps/web/__tests__/search-filters.test.tsx::filters from and to the address`; `cdt` reload and back |
| 7 | mobile drawer count | `apps/web/__tests__/search-filters.test.tsx::drawer shows the count before applying`; `cdt` at 390 px |
| 8 | no result with filters | `apps/web/__tests__/search-filters.test.tsx::clear the filters from the empty state` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge and run the migration's down step (enum back to four values, `ACCEPTABLE` and `VERY_GOOD` rows → `FAIR` and `GOOD`, new columns dropped). Data entered in the new fields is lost on rollback; say so before running it on a shared database.
