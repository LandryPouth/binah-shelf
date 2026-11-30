# Tasks — Story 06-05

## Status

in-progress

## Pre-Implementation

- [x] Read `RULES.md`, this story's `spec.md` and `plan.md`, boards Recherche-live, Recherche-live-mobile, Recherche-mobile
- [x] `git fetch && git merge origin/develop` (epic 02 touches the bars) — branch based on 06-04, `develop` has nothing it lacks (`git log HEAD..develop` empty)

## Implementation

- [x] `GET /v1/search/suggest` with its e2e; OpenAPI regenerated
- [x] Live search component in `packages/ui` (dropdown, results inside the search drawer, keyboard navigation, request discipline)
- [x] Wired into the bar's search and the home's hero field
- [x] Mobile search drawer opened by the bar's icon and the hero field (replaces « tab bar hidden while the keyboard is up », human decision 30/11)
- [x] Idle `/search`: chips, recent searches of this browser

## Validation

- [ ] Commands of `plan.md` green
- [x] `cdt` at 1440 px and 390 px (desktop Chrome, mobile emulation); the Android emulator check was dropped by the human (30/11)

## Human to-do

## Result

What changed:

- API: `GET /v1/search/suggest?q=` (`SearchController.suggest`, `SearchService.suggest`), 2–100 characters (`SUGGEST_MIN_LENGTH`, `SEARCH_RULES.suggestMin`), 4 copies, ≤ 2 authors, the full search's `total`; `search` and `suggest` now share one statement builder (`inTimeLimit`, `pageItems`, `PAGE_ORDER`). OpenAPI and client regenerated (`SuggestResults`).
- `packages/shared`: `SEARCH_RULES.suggestMin`, `suggestQueryText`, `xafDigits` (« 2 000 » for « 2 000 FCFA »).
- `packages/ui`: `LiveSearch` + `useLiveAnswer` (`components/live-search.tsx`: desktop dropdown, `inline` list for the drawer), `SearchDrawer` (`components/search-drawer.tsx`); `TopNav` takes `search.live`, `search.closeLabel`, `search.hint`, and its phone search icon opens the drawer.
- `apps/web`: `useLiveSearchSource` (`components/search/use-live-search.ts`), `HeroSearch` (`components/home/hero-search.tsx`: the field on a computer, a trigger of the drawer on a phone), idle page `app/(reader)/search/idle.tsx` + `components/search/recent-searches.tsx`, `lib/recent-searches.ts`, `suggestListings` in `lib/search.ts`; `liveSearch`, `nav.searchClose`, `search.idle` messages; `liveSearch` and `book` sent to the browser on every page; the `/search` placeholder (`pages.search`) removed.

Tests run (single files, before the full verify): `apps/api/test/search.e2e-spec.ts` (18 passed, 1 skipped: the CI-only p95), `apps/api/src/catalog/search-query.spec.ts`, `packages/shared` (11), `packages/ui/src/components/live-search.test.tsx` (11), `packages/ui/src/components/navigation-bars.test.tsx` (23), `apps/web/__tests__/live-search.test.tsx` (7), and the web tests touched (`search-field`, `shell`, `home`, `search-page`, `client-messages`, `states`); `tsc --noEmit` on api, ui, web; oxlint on api, ui, web; `check-tokens`, `check-messages`, `check-project-name`, `lint:deps`.

Deviations:

- Idle chips: only the board's word chips are shown (9 of 13). The filter chips « Moins de 3 000 F », « Près de Bastos », « Occasion très bon état » and « Livres en anglais » (price, place, condition, language) are left out until story 06-02's filters can read them: as plain text searches they would lead to zero results (coordinator, 30/11). The middle row is shifted left a little instead of being cut off at the screen's edge as on the board.
- Mobile (human decision, 30/11/2026): the search happens in a drawer that the bar's icon and the hero field open, field at its top and results under it; the first run's field unfolded in the bar, panel above the keyboard and tab bar hidden while typing were removed (plan.md Decisions, criterion 5 reworded).
- `searchHref` moved to `lib/search.ts` (re-exported by `lib/home.ts`): the browser bundle of the live search must not import `lib/home.ts`, which reads the server's API client (`next/headers`); the first browser check failed on it (Next build error), the unit tests could not see it.
- The hero's dropdown lines up on the field's right edge (`align="end"`), the page's edge, instead of overflowing it.

### Rollback Notes

- Revert the story's commits: the bars go back to submit-only search, `/search` without `q` to its placeholder (restore `pages.search` and its `PLACEHOLDER_PAGES` entry with the revert). No schema change, no migration; `apps/api/openapi.json` and `packages/openapi-client/src/schema.ts` revert with it.
- Browser data: the `binah.recent-searches` localStorage key is left in readers' browsers; harmless (nothing reads it after a revert).
