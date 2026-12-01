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
- **Only the books scroll (human request, 01/12/2026).** *Its look is superseded by the approved design below; the behaviour (independent scroll, a held head) stays.* « le scroll de la page et du filtre doivent être indépendants. Quand on scroll aussi, les catégories, le titre et les filtres doivent être sticky, juste les livres scrollent. »
  - **Column.** It holds under the nav (`sticky top-[70px]`, `h-[calc(100svh-70px)]`, overflow hidden). Its head (« Filtres », « Tout effacer ») is fixed; the families sit in their own scroll (`overflow-y-auto`, `overscroll-contain`). Scrolling the page never moves the column, and scrolling the column never moves the page.
  - **Head on a computer.** The title, the rayons, the count, « Trier » and the active filters form one head (`ResultsHead`, sticky at 70 px), so only the book grid passes under it. At rest it lies flat on the page. Once a sentinel just above it has gone under the nav (IntersectionObserver, `rootMargin` = −nav height), it floats, so it takes `glass-bar` with its shadow.
  - **Head on a phone.** Only the counts hold, at 60 px, in glass once stuck. The title and rayons would take too much of a small screen. « Filtres » stays in the floating bar at the bottom (board Recherche-mobile), and the drawer is unchanged.
  - **Constant top.** The heights are the top nav's (`h-15` / `desktop:h-[70px]`). The Binah nav does not hide on scroll; it only steps aside once the footer fills the screen, by which point the results are off screen.
  - **Page gutter.** The page takes back the desktop top gutter (`-mt-12`), so at rest the column ends at the screen's foot, not 48 px below it.
- **Approved search design « Le relevé du rayon » (human, 01/12/2026).** The first sticky head was « trop ». A design pass produced a prototype and a brief, which the human approved:
  - **One scroll state, on `<html>`.** `useBars` (`packages/ui/src/hooks/use-bars.ts`), mounted once by the reader and seller shells, writes `data-scrolled` (past 8 px), `data-bars-hidden` (going down more than 12 px past the last turn, never above 150 px; pure `nextBarsState`) and `data-away` (`nextAway`, shared with the shell's pill). Every bar reads them in CSS, like `data-footer-on`. It replaces the head's sentinel and `data-stuck`.
  - **The nav steps aside going down.** On every page, the top nav (`BarFrame`) and the phone's tab bar hide while the reader goes down and come back on any move up, or on a keyboard focus inside. This is a shell-wide behaviour change the brief asked for. The tab bar springs back (420 ms) and fades instead of sliding when less motion is asked.
  - **Desktop: the nav and one band read as one surface.** The band (112 px, never grows) holds the filters' head (« Filtres » and its count, « Tout effacer », the filters in force on one line) and the results' head (title, count, « Trier », rayons). It is bare at rest and one `glass-bar` with the nav once scrolled; on this page the nav casts no shadow, the band does. Its edge-to-edge fill is a `before:` layer, so its content lines up with the column below, and the shell clips that layer at the screen's edge (`bandRoom`, `overflow-x: clip`, which keeps `sticky`).
  - **Column.** Under the band, frameless rows (a tick, the label, the count; nothing at 0), serif family names, no share bars and no price histogram, in a `ScrollArea`. It slides up with the band; its height steps once the slide is over, never animated.
  - **Many filters.** The band's line never wraps: what does not fit is a « +N » (`fitCount`, measured on an unseen copy and on resize), which opens every filter in force in a `glass-panel` popover. This keeps removing one filter reachable from the band, whatever the column's scroll.
  - **Phone.** The title scrolls away and the rayons hold. The old floating bar (a search field and a dark square) is replaced by `SearchDock`: one glass « Filtres » pill (the query and two filters named, « +N », the count at its right end), which drops into the tab bar's place when the tab bar hides. Past 1.5 screens a round ↑ bubble flies in, bumps the pill and settles beside it; the shell's « Haut de page » pill is hidden on a phone when the dock is there.
  - **Tokens (app-wide, approved).** `--shadow-bar` is softer; `glass` goes from 88 % to 92 % (no page text may read through an island); a new `--shadow-thumb` for the slider's thumbs; `--ease-spring` and the dock keyframes. The dock's 260–460 ms are an exception to the 240 ms rule, recorded in `tokens.md`, like the footer's.
  - **Shared components.** `ScrollArea` now defaults to `type="hover"`, a 600 ms fade and `overscroll-contain`, with a thin trackless thumb. The `Slider` is a 2 px ink line with 18 px thumbs. Its thumb hover is `ink-2`, not the brief's `muted`: the token lint reads `bg-muted` as shadcn's old surface. « Libraires » in the tab bar is lucide `Book`.
  - **Result tiles name the place**, « shop · district ».
- **The shop facet is capped at 30, the cities are counted in SQL (review 06-02, P2-2; coordinator's decision, 01/12/2026).** The shop list used to be every shop with a matching copy, and the cities were summed in JS from that list. It is now:
  - the 30 shops with the most copies (then by name), drawn from the facet's own group (`by_store` joined to `Store`, no scan of every shop), plus the chosen shop even past the 30 or at 0;
  - `storesTotal`, the number of shops with a copy the words match, listed or not;
  - the cities summed in SQL over every shop, so the cap never changes them.

  The column's « Voir plus » shows up to those 30. When `storesTotal` is above the list, a line under the shops says so (« Les 30 boutiques les mieux fournies, sur N »). The limit is `SEARCH_FILTERS.storeFacetLimit` (shared) and `STORE_FACET_LIMIT` (API), and a spec keeps them equal.
- **A cursor belongs to its search (review 06-02, P3-4).** Besides its order, a cursor carries a short hash (8 characters, sha256, base64url) of the normalised words and the filters (`searchScope`). Sent back under other words or filters, it answers `INVALID_CURSOR` instead of continuing from a place in another list. Case and accents do not change the hash, as they do not change what matches.
- **No index on the rayon (review 06-02, P3-1).** The rayon is filtered after the words' join (on the materialised `matches`), and the facets need every rayon, so no plan could use `Book_rayon_idx`. It was removed from the migration before merge, and a migration test pins its absence.
- **A copy's publication is read in milliseconds only for the page (review 06-02, P2-3).** With a spread catalogue, the filter-only searches went over the p95 budget. Each of the 20 000 copies computed `extract(epoch …)` (numeric) only to be sorted. `matches` now carries `createdAt`. `newest` sorts on it, the page's JSON computes `createdMs`, and the cursor's milliseconds come back as a timestamp (`'epoch' + ms`), exact for a `timestamp(3)`.
- **The live count asks nothing the API would refuse (review 06-02, P3-8).** On a filter-only address, unticking everything stages neither words nor a filter. The preview then sends no request, which would be `INVALID_QUERY`, and the drawer offers « Voir les exemplaires ».
- **One scroll state, read where it is written (review 06-02 round 2).** `useBars` is the page's only scroll listener. `BarFrame` (the glass, `data-scrolled`), `BackToTop` and the dock (`data-away`) read the `<html>` attributes through `useHtmlFlag`. `useScrolled` is gone, and `nextAway` lives with `useBars` (re-exported by `back-to-top`). The admin shell mounts `BarsState hideBars={false}`: its bar keeps the glass and never steps aside.
- **A bar brought back by focus is never covered (review 06-02 round 2).** The rules:
  - Hidden under reduced motion, the nav and the tab bar fade in place and take no tap (`pointer-events-none`; not `invisible`, so a focus still brings them back).
  - The dock only drops into the tab bar's place while no focus is inside the tab bar.
  - The band and the column only follow the nav up while no focus is inside the nav.
  - `scroll-padding-top` on `<html>`: 60/70 px for the nav on every page, and on the search 60 + 39 px (phone) or 70 px + 7rem + 1 px (computer), so a focused tile never lands under the glass.
- **Assistive semantics (review 06-02 round 2).**
  - A one-choice family (shop, city, sort) is a `radiogroup` named by its legend: one tab stop, the arrows and Home/End move, Space or Enter chooses. The arrows apply nothing, since a choice is a new search.
  - The drawer's count is read once settled, from an `<output>` (`countStatus`); the button is no live region.
  - An empty rayon is plain text with its 0 in an `sr-only` span.
  - « F » comes from `search.filters.currencyShort`.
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

### Deploy (review 06-02, P3-7)

The migration is not expand/contract:
- **It drops FAIR.** Removing it from `BookCondition`, and adding VERY_GOOD and ACCEPTABLE, means an app instance still running the previous build cannot read or write those listings. Its Prisma client does not know the new values, and FAIR no longer exists.
- **It locks both tables.** Adding the stored generated columns rewrites `Book`, and the type change rewrites `Listing`, each under an ACCESS EXCLUSIVE lock.

This is acceptable before launch, with no traffic. The rule: no rolling deploy across this migration. Stop the old API, run `prisma migrate deploy`, then start the new build. Once there is traffic, a change of this kind must be split: add the new values first, move the data, then remove the old value in a later release.


Revert the merge and run the migration's down step (enum back to four values, `ACCEPTABLE` and `VERY_GOOD` rows → `FAIR` and `GOOD`, new columns dropped). Data entered in the new fields is lost on rollback; say so before running it on a shared database.
