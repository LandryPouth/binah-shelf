# Tasks — Story 16-02

## Status: in-progress

## Pre-Implementation

- [x] Epic 15 landed on `develop` (check with `ai-flow status`): **not landed** (15-06, 15-07 open). Started from develop as the run ordered; see plan Decisions for the merge note on `listing-form.tsx`.
- [x] Read `spec.md`, `plan.md`, the epic index

## Implementation

- [x] Add `nextjs-toploader`, mount it in the root layout with the accent token (`components/shell/top-loader.tsx`)
- [x] ~~`useNavigate`~~ the app router `useRouter` of `i18n/navigation.tsx` starts the bar; `useTrackLoading` (`lib/loading.ts`); ~~`stopClick`~~ not needed (plan Decisions)
- [x] Every `router.push|replace` already goes through the app router; the two raw ones (language switcher, locale sync) moved to it; the lint restriction (`apps/web/.oxlintrc.json`)
- [x] Inert clicks inside links: none exist (the heart is laid over the card, outside its link); proven by `top-loader.test.tsx`
- [x] Wrap the shared submit paths with `trackLoading`

## Validation

- [x] Commands of `plan.md` green, through `heavy ai-flow verify --story`
- [x] Browser at 390 px (Slow 3G) and 1440 px via `binah-heavy binah-serve` and `cdt`

## Human to-do

- [ ] (before: merging 15-06 or 16-02, whichever lands second) The studio that replaces `components/seller/listing-form.tsx` must send « Publier » / « Enregistrer » through `useTrackLoading` and navigate with the app router (lint refuses the raw one). The run does this at merge if it holds the second branch.

## Result

- **Bar**: `nextjs-toploader@3.9.17` (pinned) mounted once in `app/[locale]/layout.tsx` through `TopLoader`: `var(--color-accent)`, 3 px, no spinner, z-index 1600 (above `z-50` dialogs and the glass header), `aria-hidden`, `pointer-events: none`. With reduced motion: no crawl, no glow, no transition.
- **Navigation**: the app router (`i18n/navigation.tsx`) starts the bar before `push` / `replace`; it stays one stable object. Lint (`no-restricted-imports`) refuses `useRouter` from `next/navigation` and `next/router` outside it.
- **Actions**: `useTrackLoading` around add to cart (and replace), cart suggestion « Ajouter », « Payer », « Accepter », « Colis prêt », order cancel / back to cart, seller publish / save / withdraw / remove (new and edit), account forms.
- **Tests** (targeted, green): `top-loader.test.tsx` (4), `navigation-loading.test.tsx` (5), `lint-router.test.ts` (2), action assertions added to `cart`, `listing-form`, `seller-parcels`; the 22 existing files of the touched components (260 tests) green; `tsc --noEmit` clean; `pnpm lint` no error (warnings predate the story). The loader is faked for every web test in `__tests__/setup.ts` (the real NProgress keeps timers that outlived a file's jsdom: one intermittent unhandled error before the change).
- **Browser** (cdt, one tab, closed; servers via `binah-heavy binah-serve`; signed in on a private copy `binah19_browser` with a scratch password on an existing reader, copy only):
  - 390 px, Slow 3G, fr: link « Mongo Beti » → bar at once, `rgb(37, 99, 166)` (the accent), 3 px, z 1600, `aria-hidden="true"`, `pointer-events: none`; done 3.2 s later when the page arrived. Book card link → bar, done on `/fr/books/mission-terminee`. Language switch « English » → bar, done on `/en/books/mission-terminee`. Signed in: heart → copy toggled, **no bar**. « Ajouter au panier » → bar, done 0.86 s later with the API's answer. External link (`https://openlibrary.org/`) → **no bar**.
  - 1440 px, Slow 3G, en, `prefers-reduced-motion: reduce`: filter « Good » → bar, done on `?condition=GOOD`; `box-shadow: none`, the bar held at its start (`translate3d(-92%…)`) with no crawl until done.
- **Verify** (14/12, `heavy ai-flow verify --story`, on `c5596aed`): passed — typecheck, test, lint, lint:deps ok; scan clean. Warnings: criteria not ticked (left for review), 3 criteria reworded at implementation (plan Decisions), no coverage report.
