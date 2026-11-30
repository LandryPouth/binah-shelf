# Tasks — Story 06-05

## Status

in-progress

## Pre-Implementation

- [x] Read `RULES.md`, this story's `spec.md` and `plan.md`, boards Recherche-live, Recherche-live-mobile, Recherche-mobile
- [x] `git fetch && git merge origin/develop` (epic 02 touches the bars) — branch based on 06-04, `develop` has nothing it lacks (`git log HEAD..develop` empty)

## Implementation

- [x] `GET /v1/search/suggest` with its e2e; OpenAPI regenerated
- [x] Live search component in `packages/ui` (dropdown, drawer above the keyboard, keyboard navigation, request discipline)
- [x] Wired into the bar's search and the home's hero field
- [x] Tab bar hidden while the keyboard is up
- [x] Idle `/search`: chips, recent searches of this browser

## Validation

- [ ] Commands of `plan.md` green
- [ ] `cdt` at 1440 px; Android emulator for the keyboard, then closed and checked empty

## Human to-do

## Result

What changed:

- API: `GET /v1/search/suggest?q=` (`SearchController.suggest`, `SearchService.suggest`), 2–100 characters (`SUGGEST_MIN_LENGTH`, `SEARCH_RULES.suggestMin`), 4 copies, ≤ 2 authors, the full search's `total`; `search` and `suggest` now share one statement builder (`inTimeLimit`, `pageItems`, `PAGE_ORDER`). OpenAPI and client regenerated (`SuggestResults`).
- `packages/shared`: `SEARCH_RULES.suggestMin`, `suggestQueryText`, `xafDigits` (« 2 000 » for « 2 000 FCFA »).
- `packages/ui`: `LiveSearch` + `useLiveAnswer` (`components/live-search.tsx`), `useKeyboardInset` / `useKeyboardOpen` (`hooks/use-keyboard-open.ts`); `TopNav` takes `search.live` and `search.closeLabel`, unfolds its field in the bar on a phone; `TabBar` steps aside while the keyboard is up.
- `apps/web`: `useLiveSearchSource` (`components/search/use-live-search.ts`), `HeroSearch` (`components/home/hero-search.tsx`), idle page `app/(reader)/search/idle.tsx` + `components/search/recent-searches.tsx`, `lib/recent-searches.ts`, `suggestListings` in `lib/search.ts`; `liveSearch`, `nav.searchClose`, `search.idle` messages; `liveSearch` and `book` sent to the browser on every page; the `/search` placeholder (`pages.search`) removed.

Tests run (single files, before the full verify): `apps/api/test/search.e2e-spec.ts` (18 passed, 1 skipped: the CI-only p95), `apps/api/src/catalog/search-query.spec.ts`, `packages/shared` (11), `packages/ui/src/components/live-search.test.tsx` (10), `packages/ui/src/components/navigation-bars.test.tsx` (24), `apps/web/__tests__/live-search.test.tsx` (7), and the web tests touched (`search-field`, `shell`, `home`, `search-page`, `client-messages`, `states`); `tsc --noEmit` on api, ui, web; oxlint on api, ui, web; `check-tokens`, `check-messages`, `check-project-name`, `lint:deps`.

Deviations:

- Idle chips: only the board's word chips are shown (9 of 13). The filter chips « Moins de 3 000 F », « Près de Bastos », « Occasion très bon état » and « Livres en anglais » (price, place, condition, language) are left out until story 06-02's filters can read them: as plain text searches they would lead to zero results (coordinator, 30/11). The middle row is shifted left a little instead of being cut off at the screen's edge as on the board.
- Mobile results: a non-modal drawer with the Overlay's look, not the modal `Overlay` component (plan.md Decisions).

### Rollback Notes

- Revert the story's commits: the bars go back to submit-only search, `/search` without `q` to its placeholder (restore `pages.search` and its `PLACEHOLDER_PAGES` entry with the revert). No schema change, no migration; `apps/api/openapi.json` and `packages/openapi-client/src/schema.ts` revert with it.
- Browser data: the `binah.recent-searches` localStorage key is left in readers' browsers; harmless (nothing reads it after a revert).
