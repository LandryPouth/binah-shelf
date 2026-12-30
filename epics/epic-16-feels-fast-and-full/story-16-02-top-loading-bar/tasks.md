# Tasks — Story 16-02

## Status: done

## Pre-Implementation

- [x] Epic 15 landed on `develop` (check with `ai-flow status`): **not landed** (15-06, 15-07 open). Started from develop as the run ordered; see plan Decisions for the merge note on `listing-form.tsx`.
- [x] Read `spec.md`, `plan.md`, the epic index

## Implementation

- [x] Add `nextjs-toploader`, mount it in the root layout with the accent token (`components/shell/top-loader.tsx`)
- [x] ~~`useNavigate`~~ the app router `useRouter` of `i18n/navigation.tsx` starts the bar; `useTrackLoading` (`lib/loading.ts`); `stopClick` (`packages/ui/src/lib/stop-click.ts`, added at review round 1, plan Decisions)
- [x] Every `router.push|replace` already goes through the app router; the two raw ones (language switcher, locale sync) moved to it; the lint restriction (`apps/web/.oxlintrc.json`: `next/navigation`, `next/dist/client/components/navigation`, `next/router`, `next/compat/router`)
- [x] Inert clicks inside links: the heart needs none (laid over the card, outside its link); the phone's search entries (dock, hero pill, magnifier) hold their click with `stopClick`; new tab, modified click, download, hash, same address and `target="_self"` handled in `top-loader.tsx`; all proven by `top-loader.test.tsx` with the real library
- [x] Wrap the shared submit paths with `trackLoading`

## Validation

- [x] Commands of `plan.md` green, through `heavy ai-flow verify --story` (re-run at closure, after review round 2)
- [x] Browser at 390 px (Slow 3G) and 1440 px via `binah-heavy binah-serve` and `cdt`

## Human to-do

- [x] (before: merging 15-06 or 16-02, whichever lands second) The studio that replaces `components/seller/listing-form.tsx` must send « Publier » / « Enregistrer » through `useTrackLoading` and navigate with the app router (lint refuses the raw one). The run does this at merge if it holds the second branch. — obsolete (30/12/2026) : les deux sont fusionnées ; `studio/listing-studio.tsx` utilise `useTrackLoading`, `listing-form.tsx` n'existe plus.

## Result

- **Bar**: `nextjs-toploader@3.9.17` (pinned) mounted once in `app/[locale]/layout.tsx` through `TopLoader`: `var(--color-accent)`, 3 px, no spinner, z-index 1600 (above `z-50` dialogs and the glass header), `aria-hidden`, `pointer-events: none`. With reduced motion: no crawl, no glow, no transition.
- **Navigation**: the app router (`i18n/navigation.tsx`) starts the bar before `push` / `replace`; it stays one stable object. Lint (`no-restricted-imports`) refuses `useRouter` from `next/navigation` and `next/router` outside it.
- **Actions**: `useTrackLoading` around add to cart (and replace), cart suggestion « Ajouter », « Payer », « Accepter », « Colis prêt », order cancel / back to cart, seller publish / save / withdraw / remove (new and edit), account forms.
- **Tests** (targeted, green): `top-loader.test.tsx` (4), `navigation-loading.test.tsx` (5), `lint-router.test.ts` (2), action assertions added to `cart`, `listing-form`, `seller-parcels`; the 22 existing files of the touched components (260 tests) green; `tsc --noEmit` clean; `pnpm lint` no error (warnings predate the story). The loader is faked for every web test in `__tests__/setup.ts` (the real NProgress keeps timers that outlived a file's jsdom: one intermittent unhandled error before the change).
- **Browser** (cdt, one tab, closed; servers via `binah-heavy binah-serve`; signed in on a private copy `binah19_browser` with a scratch password on an existing reader, copy only):
  - 390 px, Slow 3G, fr: link « Mongo Beti » → bar at once, `rgb(37, 99, 166)` (the accent), 3 px, z 1600, `aria-hidden="true"`, `pointer-events: none`; done 3.2 s later when the page arrived. Book card link → bar, done on `/fr/books/mission-terminee`. Language switch « English » → bar, done on `/en/books/mission-terminee`. Signed in: heart → copy toggled, **no bar**. « Ajouter au panier » → bar, done 0.86 s later with the API's answer. External link (`https://openlibrary.org/`) → **no bar**.
  - 1440 px, Slow 3G, en, `prefers-reduced-motion: reduce`: filter « Good » → bar, done on `?condition=GOOD`; `box-shadow: none`, the bar held at its start (`translate3d(-92%…)`) with no crawl until done.
- **Verify** (14/12, `heavy ai-flow verify --story`, on `c5596aed`): passed — typecheck, test, lint, lint:deps ok; scan clean. Warnings: criteria not ticked (left for review), 3 criteria reworded at implementation (plan Decisions), no coverage report.

### Review round 1 fixes (14/12)

- P1 fixed: the phone's search entries hold their click with `stopClick` (`packages/ui/src/lib/stop-click.ts`), so the bar's document listener never sees it; P2 fixed: new tabs, modified clicks, downloads, hash links and the page's own address stay dark (`leavesBarDark` in `top-loader.tsx`, ahead of the library's listener). `useRefreshWithLoading` keeps the bar until the refreshed page after « Accepter » / « Colis prêt »; the loader mounts once hydrated (no remount at hydration).
- Browser check (cdt, 390 px, binah19_browser, no sign-in needed): on `/fr`, the hero pill and the dock's « Chercher » open the search drawer, no bar just after nor 2 s later, URL unchanged; on `/fr/stores`, the bar's magnifier opens the drawer with no bar. In dev, Next's dev-tools portal covers the magnifier's corner, so cdt's coordinate tap hit the portal: the magnifier was checked with a direct click on the element (dev only, not the app). Control: a book link (« Ville cruelle ») lights the bar and it finishes on arrival. Slow 3G made cdt navigations time out on this machine, so the entries were checked at full speed (the test with the real library covers the timing). No console errors; servers stopped, ports free.
- `apps/web/__tests__/live-search.test.tsx` read `defaultPrevented` from a document bubble listener, which the click no longer reaches by design: it now reads the event captured on its way down (same assertion) and also asserts the click never reaches the document.

### Review round 2 fixes (14/12)

- PASS with 5 P3, all fixed: `answered()` in `top-loader-mock.ts` holds a fake request's answer one microtask and records whether the bar runs then, so `wrapped()` now fails a bar started after the request (a late-start mutant of « Publier » fails); `target="_self"` links light the bar like any link (test red then green); lint also refuses `next/dist/client/components/navigation` and `next/compat/router` (probe file flagged twice); tasks lines and the browser criterion rewritten.
- Merged `origin/develop` twice (15-03, 11-02, 11-04, 15-05, 10-02 …): `listing-form.tsx` and `listing-editor.tsx` conflicts resolved by wrapping develop's new `createListing` / `saveListing` calls in `trackLoading`; the shelf fixture gained `photoIsCover`.
- Verify at closure: see the last `verify` evidence (all four commands ok). A first run timed out at 1200 s under slot contention with every task green (web 89 files, 1316 tests).

### Rollback

- Front only, no migration, no API change, no data: revert the story's merge commit. Removing `<TopLoader />` from `app/[locale]/layout.tsx` alone switches the bar off (`trackLoading` and the app router then start and finish a bar nobody draws: harmless); the lint rule and `stopClick` can stay.
