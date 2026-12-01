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
- **Recent searches** are written on a full search (Enter, the magnifier, « Voir les N résultats », an author row) and, since review round 1, on opening a suggestion chip (home, idle page, drawer) or a recent search (`SearchLink`), kept as typed (newest first, 5, case-insensitive once), read through `useSyncExternalStore` so a blocked storage renders the page without « Récentes ».
- **30/11/2026, demandé par l'humain — every phone search entry opens the drawer, the tab bar's « Chercher » included**: the bar's magnifier, the dock's « Chercher » (`TabBarItem.onOpen`), the home's hero pill and the idle page's bar (`SearchDrawerTrigger`) all open the page's ONE drawer, the bar's, whose state is the app's (`apps/web/lib/search-drawer.ts`, a tab-wide store; `TopNav.search.drawer`), on every page `/search` included; their `href` stays `/search` for no-JS and modified clicks. The dock keeps `aria-current` on the page's own tab (the drawer is a dialog). Before typing the drawer shows what the idle page shows: `SearchSuggestions` (the chips and « Récentes », the same components), so their messages moved from `search.idle` to `liveSearch.idle` (sent to every page with the bar). The idle `/search` page stays for direct links and no-JS, with the board's floating bar as a trigger.
- **30/11/2026, décidé pour l'humain — one cart on a phone**: the cart was in the top bar and in the tab bar. At ≤ 700 px it lives in the tab bar only (thumb reach, it has the count); the mobile top bar keeps the logo and the magnifier (the capsule is `hidden desktop:flex`). Desktop unchanged.
- **Review round 1 — the live search's cost** (security P2-2): `suggest` runs under its own 500 ms statement limit (`SUGGEST_STATEMENT_TIMEOUT_MS`, 503 `SEARCH_TOO_SLOW` past it; the dropdown keeps what it had), decides the author match once per found book (an `authorMatch` column of `ranked`, carried narrow) instead of per copy, and is measured in the CI p95 test (« de », « ma », six words; 57 / 32 ms locally at load 6). Not done: dropping the typo tolerance on the word being typed — `total` must stay the full search's count (« Voir les N résultats » says what the page shows), which a different matching would break.
- **Review round 1 — suggestions are cacheable** (security P2-3): a 200 of `suggest` carries `Cache-Control: public, max-age=30, s-maxage=30` (set after the search succeeded, never on a 400/503: Nest's `@Header` would have marked those too); the browser call dropped `no-store`. A copy sold out in those 30 s can still be suggested; its page says so. The full search stays uncached (its page is per request).
- **Review round 1 — after a 429 the live search stays quiet** (security P3-3): `quietAfterRateLimit` (apps/web/lib/search.ts), one per tab, fails every call without network until the `Retry-After` (60 s at most) — the limit is 120 suggestions a minute per address (global guard, per route), shared behind a mobile operator's NAT. Enter keeps opening the full search (its own budget).
- **Review round 1 — `SearchDrawer` is built on `OverlayDrawer`** (UI P3-6): the mobile branch of `Overlay` is exported as `OverlayDrawer` (vaul bottom drawer, handle, focus trapped and returned, never-drawn close button), which `Overlay` and `SearchDrawer` both use: one implementation of the drawer's rules. The drawer's field is keyed per opening (vaul may keep the content mounted through its exit animation) so each opening starts from the page's query and focuses the field.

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
| 5 | mobile search drawer | `packages/ui/src/components/live-search.test.tsx::SearchDrawer on a phone`, `apps/web/__tests__/live-search.test.tsx::the bar's search icon and the hero's field are triggers`, `::the bar's magnifier and the dock's « Chercher » open the drawer on every page`, `::the idle page's floating bar … is a trigger`; `cdt` at 390 px (emulator dropped by the human, 30/11) |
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

## Review findings

### Round 1

Two independent reviews (security/API, tests/spec/UI), no P1. Every finding fixed in `fix(search): review round 1 of story 06-05`.

Security / API:

| # | Finding | Fix |
|---|---|---|
| P2-1 | A NUL byte in `q` (`?q=ab%00`) passed validation, Postgres 22021 → 500 and a server error log, unauthenticated; `/v1/search` (06-01) too | `readSearchQuery` refuses any C0 control or DEL left after the spaces are collapsed (`hasControlCharacter`) → 400 `INVALID_QUERY` on both routes; `searchQueryText` (packages/shared) mirrors it; e2e on both routes + unit tests + an API/web agreement test. Red→green: removing the check turns both e2e red (500), restoring turns them green |
| P2-2 | Each keystroke cost a full search (author LIKE per copy, 2 s limit, not cancelled by the client's abort) | own 500 ms limit (503 past it), author match once per book (`authorMatch` in `ranked`), suggest added to the CI p95 test (« de », « ma », six words). Red→green: forcing the full limit back turns « a suggestion the database stops at its own short limit answers 503 » red (200), restoring turns it green. Typo tolerance kept on the last word (Decisions) |
| P2-3 | No Cache-Control on `suggest`; the client asked `no-store` | 200 only: `public, max-age=30, s-maxage=30`; the browser call caches. Red→green: not setting the header turns « an answer may be reused for 30 s » red, restoring turns it green |
| P3-1 | Author rows matched the ISBN digits closing `searchText` (« 978 ») | `AUTHOR_TEXT` drops the last word (the digits) when the book has an ISBN; e2e « 97800 », « ndiaye 000977 » give no author row, « ndiaye » does |
| P3-2 | An author over 100 characters opened `/search?q=…` → 400 page | the web source drops author rows the search would refuse as a query; test |
| P3-3 | A 429 (shared mobile NAT) gave a silent empty dropdown and a request per key | `quietAfterRateLimit`: quiet until `Retry-After` (≤ 60 s), no network meanwhile; limit documented (Decisions); tests |
| P3-4 | No 503 or NUL test for `suggest` | both added (`suggestTimeoutMs = 1`, control characters) |

Tests / spec / UI:

| # | Finding | Fix |
|---|---|---|
| P2-1 | The phone drawer closed only on `[value, currentPath]`: a row, « Voir les N résultats », an author or a submit on the same path left it open | `LiveSearch.onLeave`, called on each of them; `SearchDrawer` closes on it. Test « leaving for a row, « Voir les N résultats » or a submit closes the drawer, even on the same path ». Red→green: an `onLeave` that does nothing turns it red, restoring turns it green |
| P2-2 | The idle `/search` had no search entry on a phone (board Recherche-mobile's floating bar) | the board's glass bar « Titre, auteur, ISBN… » above the tab bar, a `SearchDrawerTrigger`; test. Red→green: removing the bar turns « the idle page's floating bar … is a trigger » red, restoring turns it green |
| P3-1 | The drawer ignored a pre-filled query (live text started empty, the cross computed once) | `LiveSearch.defaultText`; the drawer's field is keyed per opening; test (value, cross, results at once) |
| P3-2 | No `maxLength` on the bar and drawer fields | `LiveSearchSource.maxLength` (SEARCH_RULES.queryMax) spread with the field's props; tests (ui, web) |
| P3-3 | `aria-controls` pointed at nothing with zero results | set only when the listbox exists; asserted on desktop and in the drawer |
| P3-4 | Drawer close paths untested; the hint hidden by a CSS sibling selector | the hint is rendered instead of the results (`LiveSearch.idle`), not hidden by CSS; tests for backdrop click + focus return, hint replaced by results, no result and failure inside the drawer |
| P3-5 | Chip, hero chip and recent-row clicks were never recorded | `SearchLink` records them; tests (idle chip and recent row move to the top, hero chip, drawer chip) |
| P3-6 | `SearchDrawer` re-implemented the Overlay's drawer branch | `OverlayDrawer` extracted from `Overlay` and used by both (Decisions) |
| P3-7 | Recent searches never tested with exactly one entry | test « one search only » |

Added in this round at the human's request (30/11/2026): the dock's « Chercher » and every phone entry open the one drawer, whose idle state shows the chips and « Récentes »; one cart on a phone (Decisions).

Also fixed after round 1 (06-04's flaky test, seen in verify): `home.e2e-spec.ts` « stopped at its time limit » relied on a 1 ms limit that the reads sometimes beat. It now puts a `pg_sleep(5)` in place of the first read, inside the service's own time-limited transaction, with a 200 ms limit. It then checks three things: the 503 `HOME_TOO_SLOW`, an answer well before the sleep ends, and no `pg_sleep` left active. It also checks that the next read answers. Red→green: a `statement_timeout` of 0 turns it red (it waits 5 s, then a Prisma error), and restoring the limit turns it green. The « 20 000 copies » test now runs `ANALYZE` after its bulk insert, because the stale statistics left by the previous run's deletes pushed it past 2 s on back-to-back runs. The file was green 5 times out of 5.
