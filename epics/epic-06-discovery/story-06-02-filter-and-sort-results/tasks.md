# Tasks — Story 06-02

## Status

in-progress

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

- [x] Commands of `plan.md` green
- [x] `cdt` at 390 px and 1440 px

## Human to-do

## Result

Implemented. Slot 1: develop merged, `generate:api`, typecheck. Slot 3: the browser check of the column and the sticky head (below), then the commit and `ai-flow verify`. In slot 2, cdt confirmed the column, the chips, « Voir plus », the sort and the glass popover (computed: 92 % fill, `blur(18px) saturate(1.4)`), before the sticky request.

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

- **The desktop head's look is to be redone.** On 01/12/2026 the human found the sticky head too heavy: the large serif rayons, its height, and the stacked meta lines. A design pass is producing a direction for them to approve, which a follow-up commit will implement. This commit captures the behaviour: filters, facets, sort, and the independent scroll with the sticky head.

- **New words drop the filters.** A new query typed in the live-search bar or drawer starts without filters (`searchHref`).
- **The rayon-alone p95 has a narrow margin.** At 76–79 ms against the 100 ms bound locally, it is the broadest search (every book). The CI result is still to be read.
- **Many shops would make a long list.** The shop facet is not capped. The column shows five and « Voir plus »; the phone's drawer lists them all. That is fine for the pilot's 8 shops and should be revisited with epic 03.

### Rollback Notes

- Files: `apps/api/prisma/{schema.prisma,seed.ts}`, migration `20261201120000_catalogue_reference`, `apps/api/src/catalog/{search.service,search.controller,search.dto,search-query,search-filters,in-stock-copies}.ts`, `packages/shared/src/search.ts`, `packages/ui/src/components/slider.tsx` (`thumbLabels`), `apps/web/{app/(reader)/search/page.tsx,components/search/*,components/catalog/search-listings.tsx,lib/search.ts,lib/client-messages.ts,messages/fr.json}`, the generated `apps/api/openapi.json` and `packages/openapi-client/src/schema.ts`.
- Data: revert the merge, then run `apps/api/prisma/rollbacks/20261201120000_catalogue_reference.down.sql` (`psql -1 -f`) and `prisma migrate resolve --rolled-back 20261201120000_catalogue_reference`. Lossy: the new reference fields and `Store.city` are dropped, `VERY_GOOD` copies become `GOOD` and `ACCEPTABLE` copies `FAIR`. Say so before running it on a shared database. The up and down steps are tested together (`test/migrations/condition-alignment.e2e-spec.ts`).
- No feature flag; no config.
