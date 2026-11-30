# Plan — Story 06-05

## Implementation Context

Likely files:
- `apps/api/src/catalog/{search.controller,search.service}.ts` (the `suggest` route), `apps/api/test/search.e2e-spec.ts` (extended);
- `packages/ui/src/components/top-nav.tsx` (the field gains a slot for the live results), a new `packages/ui/src/components/live-search.tsx` (dropdown on desktop, drawer above the keyboard on mobile, keyboard navigation), `packages/ui/src/hooks/use-keyboard-open.ts` (`visualViewport`), `packages/ui/src/components/tab-bar.tsx` (hidden while the keyboard is up);
- `apps/web/components/shell/reader-navigation.tsx` (wires the suggest call into the bar — only the search part), `apps/web/components/home/hero.tsx` (06-04's hero field), `apps/web/app/(reader)/search/{page,idle}.tsx`, `apps/web/lib/{search,recent-searches}.ts`;
- `apps/web/__tests__/live-search.test.tsx`, `packages/ui/src/components/live-search.test.tsx`;
- `apps/web/messages/fr.json`;
- regenerated `apps/api/openapi.json`, `packages/openapi-client/src/schema.ts`.

Search anchors: `useSlashFocus`, `heroSearchField`, `useHeroSearchPassed` in `top-nav.tsx` / `use-hero-search.ts`; `navigation-bars.test.tsx`; the `Overlay` and `Popover` components.

Execution mode: `STANDARD`. Scout pre-step: `no`.

**Before starting: `git fetch && git merge origin/develop`.** `reader-navigation.tsx` and `top-nav.tsx` are also touched by epic 02 (the account entry, sign-out). Change only the search part of those files; never move or rename the account props.

Avoid: identity; the account menu; the book page.

Validation focus:
- keyboard and screen-reader behaviour of the listbox;
- request discipline (debounce, abort, only the last answer);
- the keyboard-up layout on a real Android Chrome (emulator), tab bar hidden.

## Technical Notes

- `packages/ui` must not import the API client (architecture boundary): the live-search component receives a `fetchSuggestions(q, signal)` function and renders what it returns; `apps/web` supplies it.
- Recent searches: a `localStorage` key per browser, at most 5, written on submit; every access wrapped in try/catch.
- The emulator test follows the user's rule: close the emulator after use (`cdt android stop`, `cdt android kill-emulator`, then check `cdt android devices` and `tasklist.exe` are empty). In dev the emulator needs `allowedDevOrigins: ["10.0.2.2"]` (already set in epic 01).

## Decisions

- **A dedicated `suggest` route** rather than `search?limit=4`: no facets, a smaller payload on 3G, and its own throttle budget.
- **No « Recherches proches » / trending** until search statistics exist (vault rule *ui-no-fake-data*); noted as an idea, not built.
- **The dropdown is a `Popover`, the mobile results the shared `Overlay`** (RULES: one overlay component; mobile never a centred modal).
- **30/11/2026, demandé par l'humain — on a phone the search happens in a drawer**: « Pour le mobile, la recherche se passe dans un drawer : l'icône de recherche ou la barre de la landing page ou ailleurs sont juste des triggers pour ouvrir le drawer qui a la barre de recherche à l'intérieur et les résultats en dessous. » At ≤ 700 px the bar's search icon and the home's hero field are only triggers (links to `/search` without JavaScript); they open `SearchDrawer` (packages/ui): the shared Overlay's drawer (vaul, bottom, handle, focus trapped, Escape / backdrop / swipe close, focus back on the trigger), 94 dvh tall, with the search field at its top (focused on open, the keyboard comes up) and the live results right under it (`LiveSearch inline`), « Voir les N résultats » after them, so the keyboard never covers them. This replaces the first run's field unfolded in the bar with a results panel placed above the keyboard from the visual viewport (`use-keyboard-open`, removed with the tab bar's keyboard hiding: the tab bar is under the drawer). Desktop is unchanged: the dropdown under the field.
- **Author rows**: an author whose name (the part of `searchText` after the title) holds every word of the query — 1–2 letters as a word start, longer anywhere, no typo tolerance — among the copies the full search matches, grouped by the name as spelled, most books first. « 9 livres » counts distinct books in stock, « 5 libraires » distinct shops.
- **Same statement as the full search**: `suggest` and `search` share the `ranked / found / matches` CTEs and the page order (`SearchService.inTimeLimit`, `PAGE_ORDER`), so the 4 copies are the full search's first 4 and `total` is its count, under the same time limit.
- **Throttle**: the global guard already counts per route (`ThrottlerGuard` keys on the handler), so `suggest` has its own 120/min budget without a decorator.
- **The bar's field is now `role="combobox"`** (was the implicit `searchbox`) wherever the live search is wired; tests that queried `searchbox` query `combobox`.
- **30/11/2026, demandé par l'humain — no Android emulator check**: with the drawer design the keyboard no longer covers the results, so the emulator run of criterion 5 is dropped; the criterion is proven by `packages/ui/src/components/live-search.test.tsx` and `apps/web/__tests__/live-search.test.tsx` (trigger opens the drawer, field focused, results below, close returns focus) and a 390 px check in desktop Chrome (`cdt emulate --viewport 390x844x3,mobile,touch`).
- **The drawer shows « Livres » only** (board Recherche-live-mobile); the author rows are desktop's. Before the first answer it shows the idle page's hint (`liveSearch.hint`), never an empty box.
- **Recent searches** are written on a full search (Enter, the magnifier, « Voir les N résultats », an author row), kept as typed (newest first, 5, case-insensitive once), read through `useSyncExternalStore` so a blocked storage renders the page without « Récentes ».

## Test Plan

- API e2e for criterion 1.
- `packages/ui` Vitest for criteria 3 and 7 (keyboard, abort with fake timers).
- Web Vitest for criteria 2, 4, 6.
- Browser: `cdt` at 1440 px for 2–4; Android emulator for 5, then closed and checked empty.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | suggest endpoint | `apps/api/test/search.e2e-spec.ts::suggest returns 4 copies, 2 authors, total; one character refused` |
| 2 | desktop dropdown | `apps/web/__tests__/live-search.test.tsx::dropdown rows and count match the full search`; `cdt` at 1440 px |
| 3 | keyboard | `packages/ui/src/components/live-search.test.tsx::arrows, Enter and Escape` |
| 4 | hero dropdown | `apps/web/__tests__/live-search.test.tsx::hero field opens the same dropdown`; `cdt` |
| 5 | mobile search drawer | `packages/ui/src/components/live-search.test.tsx::SearchDrawer on a phone`, `apps/web/__tests__/live-search.test.tsx::the bar's search icon and the hero's field are triggers`; `cdt` at 390 px (emulator dropped by the human, 30/11) |
| 6 | idle page | `apps/web/__tests__/live-search.test.tsx::idle page chips and recent searches, storage blocked` |
| 7 | request discipline | `packages/ui/src/components/live-search.test.tsx::debounce, abort, last answer wins` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; the bars go back to submit-only search. No schema change.
