# Tasks — Story 06-02

## Status

done

## Pre-Implementation

- [x] Read `RULES.md`, this story's `spec.md` and `plan.md`, boards Recherche, Recherche-mobile, Recherche-filtres-mobile
- [x] Confirm the rayon list with the human — confirmed 01/12/2026 (spec Decision)
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing e2e for filters, facets, validation, sort
- [x] Migration: reference fields, `Store.city`, five conditions with the data step; tested on epic 01's data
- [x] Filters, facets and sort in `GET /v1/search`; OpenAPI regenerated
- [x] Seed: rayons, languages, details, five conditions, both cities
- [x] `/search` chips, filters column (side column, human decision of 01/12/2026), active-filter chips, sort, mobile drawer, address mapping, French copy

## Validation

- [x] Commands of `plan.md` green: `ai-flow verify` on `668158f` passed (typecheck, test, lint, lint:deps), `.coding-flow/runs/2026-12-01T06-31-23-290Z-verify.json`
- [x] `cdt` at 390 px and 1440 px

## Human to-do

## Result

Implemented. Slot 1: develop merged, `generate:api`, typecheck. Slot 3: the browser check of the column and the sticky head (below), then the commit and `ai-flow verify`. In slot 2, cdt confirmed the column, the chips, « Voir plus », the sort and the glass popover (computed: 92 % fill, `blur(18px) saturate(1.4)`), before the sticky request.

### Review round 3 (targeted, on `b9a0608`): PASS, three P3 fixed

- `useHtmlFlag` kept one `subscribe` per attribute (a module cache), so the MutationObserver is no longer rebuilt on every render. The test counts the observers made across three rerenders: it was 4 before, now 1.
- In a radio group the tab stop follows the focus the arrows moved (APG roving tabindex), so Tab leaves from there. The keyboard test checks the tab indexes after an arrow; it failed before the fix. The arrows still choose nothing: that is deliberate, since each choice is a new search.
- The `addEventListener` spy in `navigation-bars.test.tsx` is restored. The `home.focus()` check, which always passed in jsdom, is gone; the focus return is CSS, proven by the cdt check below.
- develop (02-06 « Mon compte ») was merged in: one conflict, `apps/web/lib/client-messages.ts`, with both sides kept (`search` with `nav` and `shell`, and the new `account`).

### Review round 2 (third commit, `fix(search): review round 2 (story 06-02)`)

The independent UI review of the second commit: FAIL, 3 P2 and 7 P3, no P1. All are fixed (Decisions in plan.md):

| Point | Fix | Proof |
|---|---|---|
| P2-1 tab bar tappable when faded | `motion-reduce:` `pointer-events-none`, back on `focus-within` | class test plus focus test (`navigation-bars.test.tsx`); cdt at 390 with reduced motion (below) |
| P2-2 dock over the focus-revealed tab bar | the dock's drop is guarded by `:not(:has([data-slot=tab-bar]:focus-within))` | class test (`search-filters.test.tsx`, old selector absent); cdt |
| P2-3 focus under nav and band | global `scroll-padding-top`, larger with the search band | cdt Shift+Tab at 1440 (below) |
| P3 band and column under a focused nav | guarded by `:not(:has([data-slot=top-nav]:focus-within))` | class test; cdt |
| P3 nav does not fade under reduced motion | opacity fade, no tap, back on focus | class test |
| P3 three scroll listeners | `useHtmlFlag`; BarFrame and BackToTop read `<html>` | one `scroll` listener with nav, pill and state mounted (fails with the old code: 3) |
| P3 rayon count unread | count in `sr-only` text | `search-filters.test.tsx` (text read, no `aria-label`) |
| P3 radios without a group | `radiogroup`, roving tab stop, arrows, Home/End | keyboard test (fails without: no `radiogroup`) |
| P3 per-tick `aria-live` | `<output>` with the settled count | status test, no other `aria-live` |
| P3 « F » hard-coded | `search.filters.currencyShort` | no failing test possible (the same text renders); `check-messages` keeps the key used |

The CSS-only points (`:has`, `scroll-padding`, `pointer-events` under a media query) cannot be computed in jsdom. They are proven by this cdt check.

**Browser check, round 2** (cdt, servers on 3108/4108 against `binah_e06e_test`, `/search?condition=GOOD`):
- **1440, Shift+Tab** from the last tile back up. `scroll-padding-top` computes to 183 px. Each focused tile's top is 183 or 215 px with the nav back (nav bottom 70, band bottom 183), never under the glass. Then the focus goes on into the column.
- **1440, focus in the nav while the bars are hidden.** Before: nav bottom 0, band top 0. After focusing the nav's first link: nav bottom 70, band top 70. The band is under the nav, not behind it.
- **390, reduced motion, bars hidden mid-page.** Tab bar `opacity: 0`, `pointer-events: none`. `elementFromPoint` at its centre lands on the page, not a tab. Nav `opacity: 0`, `pointer-events: none`. `scroll-padding-top` is 99 px.
- **390, reduced motion, focus into the tab bar.** It shows (`opacity: 1`, `pointer-events: auto`, 760–828). The dock stays at 696–748, so they don't overlap.
- **390, full motion.** Hidden: tab bar at 860–928 (out), dock at 776–828 (in its place). Focus into the tab bar: tab bar 760–828, dock 696–748, no overlap.
- **Found and fixed during this check:** the dock's reduced-motion reset (`[html[data-bars-hidden]_&]:translate-y-0`) was less specific than the new guarded drop, so under reduced motion the dock still jumped 80 px. The reset now carries the same guard, and the test asserts that pair. After the fix, at 390 with reduced motion, the dock stays at 696–748.
- At 390, `data-footer-on` was set near the footer: there the footer's rule takes the tab bar out by translate, unchanged since before this story.

### Review round 1 and the approved design (second commit)

The first commit was reviewed (PASS, 3 P2 and 9 P3). All are fixed, each with a test that fails without it:
- P2-1: self-exclusion tests for the rayon, language and city facets.
- P2-2: shop cap, `storesTotal` and cities in SQL.
- P2-3: a spread perf catalogue (50 shops, rayons, conditions, languages) with `rayon + newest` and `city + price-desc` measures.
- P3-1: the rayon index is removed.
- P3-2: HTTP price bounds and a filtered `after` page.
- P3-3: ties under `newest`.
- P3-4: the cursor is bound to its search.
- P3-5: a seam note for epic 03.
- P3-6: the `store` pattern in OpenAPI.
- P3-7: deploy note.
- P3-8: no preview for an unaskable search.
- P3-9: the repeated-price message.

The approved design (plan.md, Decisions) is implemented in the same change.

### Latency with the spread catalogue (P2-3)

The p95 test was run with `CI=true` on 20 000 books spread over 50 shops, every rayon, condition and two languages.
- **First run, red.** The filter-only searches were over the budget: `rayonAlone` 102 ms at load 7, and 158–184 ms at load 13–16.
- **Cause.** EXPLAIN ANALYZE showed every copy computing its publication in milliseconds (`extract(epoch …)`, numeric) only to be sorted.
- **Fix.** `matches` now carries `createdAt`. The milliseconds are computed for the page's copies only, and a `newest` cursor is compared through `'epoch' + ms`, exact for a `timestamp(3)`.
- **After, at load 3–4, green three runs out of three.** The last run read, in ms:

| Measure | p95 |
|---|---|
| `fiveLettersOrMore` | 28 |
| `oneOrTwoLetters` | 38 |
| `sixWords` | 23 |
| `threeOrFourLetters` | 20 |
| `suggestTwoLetters` | 39 |
| `suggestSixWords` | 19 |
| `filteredBroad` | 38 |
| `rayonAlone` | 53 |
| `rayonNewest` | 54 |
| `cityPriceDesc` | 57 |

- **What else covers it.** The whole search e2e passed after the change (31 tests, including `newest` ties across pages and a filtered `after` page).
- **GitHub CI.** Its own reading comes with the PR.

### Browser check, design slot (cdt, servers on `binah_e06e_test`, against the prototype's captures)

- **1440, at rest.** `?q=oyono&condition=NEW&condition=GOOD` matches `search-design-1440`: the band, « Filtres ² », the words with ×, the title, the count, « Trier », the underlined rayon tab, the frameless column and the tiles with « shop · district ».
- **1440, going down.** The nav leaves (`data-bars-hidden`, nav bottom at 0) and the band slides to the top. The fill is `glass-bar` (`paper` at 90 %) with the softened shadow (`0 1px 0 / .043`, `0 18px 36px -26px / .26`).
- **1440, coming back up.** The band is at 70 px and the column at 182 px.
- **1440, column scroll.** Scrolling the column to its end (111/111) leaves the page where it was. `overscroll-behavior-y` is `contain`, and there is no native scrollbar.
- **1440, many filters.** 8 filters in force: the line shows « Neuf × Comme neuf × +6 ». « +6 » opens a 260 px `glass-panel` (92 % `surface`, `blur(18px) saturate(1.4)`) listing all eight, then « Tout effacer ». This matches `search-design-1440-many-open`.
- **390, at rest.** This matches `search-design-390`: the title block, the rayon strip, the rows with their place, and the « Filtres » pill (« « oyono » · Neuf, Bon état », badge 2 on the right) above the tab bar with the `Book` icon.
- **390, going down.** The tab bar leaves and the pill drops into its place.
- **390, past 1.5 screens.** The ↑ bubble joins 8 px beside the pill, and the pair stays centred (195/390). This matches `search-design-390-merged`. The shell's « Haut de page » pill is `display: none`.
- **390, drawer.** The body ran under the footer, so it is now a flex `ScrollArea` clipped above the footer. After the fix: the serif head, frameless rows, « · défauts décrits » inline, the price line and « Voir 9 exemplaires ».
- **Other fixes found here.**
  - The dock's bubble asked for the `shell` messages, which the search segment did not send; they are added to it.
  - The price fields now write « 2 500 F », with « F » right after the number.
  - The gaps above the slider and the grid are aligned with the prototype.
- **Shell regressions.** On the home and on a book page, at 1440 and at 390:
  - the nav and the tab bar leave going down and come back going up;
  - the footer's own rule still takes over at the page's end;
  - nothing scrolls sideways;
  - the console shows no errors.

New and adapted tests (targeted runs, all green):
- `packages/ui/src/hooks/use-bars.test.ts`: `nextBarsState` (the 12 px rule, any move up, never under 150 px, a frame without a move, overscroll), `nextAway`, and the hook writing and taking back the three attributes.
- `navigation-bars.test.tsx`: the top nav and tab bar hide while going down, come back on focus, and the tab bar fades with less motion.
- `glass.test.ts`: `glass` at 92 %.
- `search-filters.test.tsx` (now 19 tests):
  - the band and the column hold and slide (the sticky and independent-scroll assertions kept, now on the band and the `ScrollArea`);
  - the phone head scrolls away;
  - `fitCount` and the « +N » popover (it stays open while filters remain, closes on the last one and on « Tout effacer »);
  - the dock pill's summary and its right-end badge;
  - the dock's hide state;
  - the bubble: inert until the threshold, join and bump, then leave;
  - the reduced-motion switch (no phase, a fade);
  - the shop limit line;
  - P3-8.
- `search-page.test.tsx`: the tile's place line, and one title per width.

### Browser check, slot 3 (cdt, the column and the sticky head)

- **1440, page scroll.** On `/search?rayon=ROMANS&condition=GOOD`, after scrolling the page to 600, the column stays at 70 px and the head is stuck at 70 px in glass (90 % `paper`, `blur(16px) saturate(1.4)`; flat at rest). The books pass under it. Beside the column the rayon chips wrapped to two lines, so they are now one line that scrolls sideways at every width; the stuck head is 274 px tall.
- **1440, column scroll.** Keyboard scroll inside the column reaches its end (267/267) while the page stays at 600, even after extra End presses. `overscroll-behavior-y` is `contain`.
- **1440, empty state.** A filtered empty state ends at the screen's foot (900/900), and so does the column.
- **390.** After scrolling, only the count row holds, at 60 px in glass; the title has scrolled away. « Filtres » stays in the floating bottom bar, and the drawer's live count works (Neuf → « Voir 15 exemplaires »).
- **Console.** No errors.
- **Sort list.** In slot 2 the glass on the sort list was measured at 92 % `surface` with `blur(18px) saturate(1.4)`. The popover's own fill used to outrank the utility, so the glass is on an inner panel.

### Browser check, slot 1 (cdt, servers on `binah_e06e_test`, before the column)

- **1440.** `/search?q=oyono&condition=NEW` loads with État set and the rayon counts (Romans 3, Scolaire 1, Essais 1, the rest at 0 and greyed). Ticking Bon état gives « Voir 9 exemplaires », and applying it writes `?q=oyono&condition=NEW&condition=GOOD`. Back returns to `condition=NEW` with 5 results. A filtered empty state (`condition=LIKE_NEW&city=DOUALA`) ended past the screen; it now ends at the screen's foot (the section is the screen's height, the empty state takes the rest).
- **390.** `?q=oyono&priceMax=6000` shows the floating bar with the « Filtres » badge 1. In the drawer, Neuf + Bon état give « Voir 8 exemplaires » before anything is applied; applying writes `condition=NEW&condition=GOOD&priceMax=6000`.
- **Console.** No errors.

### What changed

- **Migration `20261201120000_catalogue_reference`.** The reference fields, `Store.city`, five conditions (FAIR → ACCEPTABLE), the publisher in the search text, and `searchAuthor`. The rollback is `prisma/rollbacks/…down.sql`.
- **API `GET /v1/search`.** `rayon`, `condition` (repeated), `priceMin`/`priceMax`, `language`, `city`, `store` and `sort`; facets; `INVALID_FILTER`; a sort-aware cursor.
- **Web `/search`.**
  - rayon chips with counts;
  - the desktop filters column (every family open, counts, « Voir plus », « Effacer » per family, « Tout effacer »), the active filters as removable chips, and « Trier » in a glass list. It replaces the dropdown bar the human rejected on 01/12/2026; the column scrolls on its own and the results' head (title, rayons, count, order, active filters) holds under the nav in glass while only the books scroll (human request, 01/12/2026; on a phone, the counts hold);
  - the phone's floating bar with « Filtres » and its count badge, opening the drawer with a live « Voir N exemplaires »;
  - the address ↔ filters mapping in `lib/search.ts`;
  - a filtered empty state at least one screen tall, with « Effacer les filtres ».

  `idle.tsx` is unchanged.

### Tests (targeted runs so far; the full suite and `verify` come later)

- `apps/api/test/search.e2e-spec.ts` « filters, facets and sort (story 06-02) »: 5 tests, red first, now green.
- `apps/api/test/migrations/condition-alignment.e2e-spec.ts`: up on epic 01 data, down, up again.
- `search-filters.spec.ts` and `search-query.spec.ts` (cursor).
- `apps/web/__tests__/search-filters.test.tsx`: 11 tests.
  - Coverage: the column, the chips and sort, the price fields, « Voir plus », the drawer, the column's own scroll, and the sticky head with its stuck toggle at 1440 and at 390.
  - Red checks, each restored to green: breaking the live count turned 2 red; breaking the clear link, 1; removing État's « Effacer », 1; dropping the "above the nav" condition of the stuck state, 1.
- Latency, the p95 on 20 000 books (`CI=true`, local load 3–4):
  - before the one-scan facets, `rayonAlone` was 112 ms (red);
  - after: `rayonAlone` 76–79 ms, `filteredBroad` 46–63 ms;
  - the 06-01 kinds: 22–58 ms.

### Differences from the boards

- **No search field in the filter bar.** The desktop board puts one there; our top nav already carries the live search field (06-05).
- **No « En anglais » rayon chip.** It is the language filter (decision of 01/12/2026).
- **Counts on the rayon chips.** They show small counts, and a rayon at 0 is greyed, not hidden.
- **No delivery or pickup filters.** « Livraison possible » and « Retrait possible » wait for epic 07 (spec).
- **The drawer holds more than the board's.** It lists État, Prix, Langue, Ville, Boutique and Trier; the board shows État, Prix and Recevoir.

### Remaining risks and follow-ups

- **The bars now hide on every page while going down.** This is shell-wide and was asked by the brief. The home and the book page are checked in the next slot.
- **Two `h1` in the DOM on the results.** One title per width (the phone's head, the band's), each `display: none` at the other width, so a reader only ever meets one.

- **New words drop the filters.** A new query typed in the live-search bar or drawer starts without filters (`searchHref`).
- **The rayon-alone p95 has a narrow margin.** At 76–79 ms against the 100 ms bound locally, it is the broadest search (every book). The spread catalogue and the CI reading come in the next slot.

### Rollback Notes

- Files: `apps/api/prisma/{schema.prisma,seed.ts}`, migration `20261201120000_catalogue_reference`, `apps/api/src/catalog/{search.service,search.controller,search.dto,search-query,search-filters,in-stock-copies}.ts`, `packages/shared/src/search.ts`, `packages/ui/src/components/slider.tsx` (`thumbLabels`), `apps/web/{app/(reader)/search/page.tsx,components/search/*,components/catalog/search-listings.tsx,lib/search.ts,lib/client-messages.ts,messages/fr.json}`, the generated `apps/api/openapi.json` and `packages/openapi-client/src/schema.ts`.
- Data: revert the merge, then run `apps/api/prisma/rollbacks/20261201120000_catalogue_reference.down.sql` (`psql -v ON_ERROR_STOP=1 -1 -f`): one transaction whose last statement deletes the migration's `_prisma_migrations` row, so a later `migrate deploy` applies it again (`prisma migrate resolve --rolled-back` refuses an applied migration; fixed in story 03-01 review round 3). Lossy: the new reference fields and `Store.city` are dropped, `VERY_GOOD` copies become `GOOD` and `ACCEPTABLE` copies `FAIR`. Say so before running it on a shared database. The up and down steps are tested together (`test/migrations/condition-alignment.e2e-spec.ts`).
- The design's shell changes revert with the merge: `packages/ui/src/{hooks/use-bars.ts,hooks/use-scrolled.ts (removed in round 2),components/{bar-frame,tab-bar,back-to-top,scroll-area,slider}.tsx,styles/{tokens,globals}.css}`, `apps/web/app/(admin)/admin/layout.tsx`, `docs/design/tokens.md`, `apps/web/components/shell/{reader-shell,seller-shell,reader-navigation}.tsx`, `apps/web/components/catalog/listing-card.tsx`.
- No feature flag; no config.
