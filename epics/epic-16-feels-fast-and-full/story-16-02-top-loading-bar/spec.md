# Story 16-02 — La barre de chargement en haut de l'app

## User Value

A reader on a slow phone network taps a book, a shop, « Ajouter au panier » or « Publier »: a thin bar runs along the top of the screen straight away and finishes when the page or the action is done. They know the tap was taken and do not tap twice.

Owner, 13/12: « il doit avoir la barre de chargement au dessus de l'app quand on clique sur un lien ou fais une action qui demande un chargement », as in their other app.

## Requirements

### Today *(repo-observed)*

- No navigation feedback: a link click on a slow network shows nothing until the next page streams in (`loading.tsx` files exist only for some segments).
- About 25 `router.push` / `router.replace` calls in `apps/web` (filters, search submit, locale switch, post-action redirects).
- Awaited client actions (add to cart, checkout, seller saves, order accept) show only their button's own pending state.

### The bar

- `nextjs-toploader` (the library of the owner's other app) in the root `[locale]` layout:
  - colour: the accent token (`var(--…)` from `packages/ui`, never a raw hex), height 3 px, no spinner, above every overlay and the glass header (z-index from the tokens' scale);
  - `prefers-reduced-motion`: the bar still appears and completes, without the crawl animation and shadow glow.
- **Links**: every in-app `<Link>` / anchor click lights it (the library's own listener). External links, `target=_blank`, downloads, hash-only links and modified clicks (ctrl/cmd/middle) do not.
- **Programmatic navigation**: one hook `useNavigate()` in `apps/web/lib/navigation.ts` (or beside it) starts the bar, then calls next-intl's router `push` / `replace(href, { locale })`. Every `router.push` / `router.replace` of the app goes through it; a lint rule (`no-restricted-syntax` or `no-restricted-imports` on the raw router in components) keeps it that way, with the hook itself exempt.
- **Actions**: `trackLoading(promise)` (a small client helper over the library's `useTopLoader`) starts the bar and finishes it when the promise settles, success or failure. Used by the shared submit paths: add to cart, checkout « Payer », cart changes, seller « Publier » / « Enregistrer », order accept / refuse, account forms. An action under 150 ms may finish before the bar is visible; that is fine.
- **Clicks on a link that do not navigate** (a link that only opens something, such as the phone's search entries opening the search drawer; any inert control a link may hold later): a `stopClick(event)` helper (`packages/ui/src/lib/stop-click.ts`) that also calls `nativeEvent.stopImmediatePropagation()`, so the bar does not light on a click that does not navigate. The heart « Garder » sits beside its card's link, not inside it (amended at review round 1, see plan Decisions).
- The bar never blocks input and carries `aria-hidden`; screen readers keep the existing live regions.

## Acceptance Criteria

- [x] Given the root layout, when rendered, then exactly one top loader is mounted with the accent token, 3 px, no spinner (web test on the layout).
- [x] Given the app router (`useRouter` of `i18n/navigation.tsx`, which every navigation already goes through; amended at implementation, see plan Decisions), when `push("/books/x")` is called on a French page, then the bar's `start` runs before Next's `router.push("/fr/books/x")`; and `replace` of the language switch's prefixed address starts it before `router.replace` (web test with the router and loader mocked).
- [x] Given `trackLoading` around a promise that resolves, and one that rejects, then `start` then `done` run in both cases and the rejection still reaches the caller (unit test).
- [x] Given the app's sources, when lint runs, then Next's raw router (`useRouter` from `next/navigation`, or `next/router`) outside `i18n/navigation.tsx` is an error (a lint test on a fixture), and none remains.
- [x] Given the heart over a book card (laid over it, never inside its link), when clicked, then the bar does not light, while the card's own link does; given a link that only opens something (the phone's search entries: the dock's « Chercher », the hero pill, the bar's magnifier), when clicked, then the bar does not start; and a new tab, a modified click, a download, a hash link or the page's own address leaves it dark (web tests with the real loader; restored at review round 1).
- [x] Given add to cart, seller « Publier » and order « Accepter », when submitted, then `trackLoading` wraps their request (web tests on each, fake API).
- [x] Browser check at 390 px (« Slow 3G ») and 1440 px: the bar on a link to a book, on a filter change, on the language switch, on add to cart; none on the heart, on an external link or on the phone's search entries (dock, hero pill, magnifier); with reduced motion, no crawl. (Done at review round 1: the search entries at full speed, not Slow 3G, since a bar they would start has nothing to finish it at any speed; the magnifier by a direct click on the dev server. Their real-library tests cover both.)

## Edge Cases

- Navigating to the same URL: the library completes at once; no stuck bar.
- A server action that redirects: the bar started by `trackLoading` completes on the new page.
- Back/forward: the browser's own; the bar may not show (library behaviour, accepted).

## UX

- No board: a 3 px accent line at the very top, as in the other app. Nothing else changes.

## Out of Scope

- Skeletons per page (each page's own `loading.tsx` stays as it is).
- Upload progress (photo uploads have their own).
