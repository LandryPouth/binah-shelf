# Plan — Story 16-02

## Implementation Context

- Execution mode: `STANDARD`: touches every navigation path and a lint rule; no data, no access rule.
- Targets:
  - `apps/web/package.json`: `nextjs-toploader` (pinned, `heavy pnpm install`).
  - Root `[locale]` layout: `<NextTopLoader color="var(--accent token)" height={3} showSpinner={false} />`.
  - `apps/web/lib/navigation.ts` (or `lib/use-navigate.ts`): `useNavigate`; `lib/loading.ts`: `trackLoading`; `lib/click-guard.ts`: `stopClick`.
  - The ~25 `router.push|replace` call sites (`rg -n "router\.(push|replace)" apps/web --glob '!**/__tests__/**'`).
  - Inert clicks in links: `rg -n "stopPropagation" apps/web/components`.
  - ESLint config of `apps/web`: the restriction.

## Decisions

- `Assumption (owner absent 13/12)`: `nextjs-toploader` rather than a hand-made bar: it is what the other app runs, it hooks App Router navigations, and it is not a « native component » (a styled div) so the shadcn-only rule holds.
- `Assumption (owner absent 13/12)`: actions light the bar through one helper at the shared submit paths, not every button: one implementation, and quick toggles (heart) stay silent.
- The lint restriction is the guard that keeps future `router.push` calls on the hook.
- **Implementation (16-02, 13/12): the bar lives in the app's own router, not in a new `useNavigate`.** `apps/web/i18n/navigation.tsx` already wraps every `push` / `replace` of the app (story 12-01: the page's language). Its `useRouter` now starts the bar before calling Next's router, so the ~25 call sites keep their code and their tests, and there is one navigation API instead of two. The language switch passes an already-prefixed address (`pageInLocale`), which the router leaves as it is: no `{ locale }` option is needed. Criteria 2 and 4 are read on that router: start before `push` / `replace`; lint refuses `useRouter` imported from `next/navigation` (and `next/router`) everywhere but `i18n/navigation.tsx` (`no-restricted-imports` in `apps/web/.oxlintrc.json`, tests exempt). The two components that used Next's router directly (language switcher, locale sync) moved to the app's.
- **`stopClick` not added.** No inert control sits inside a link today: the shelf's heart is laid over the card as a sibling (`ListingCard` `actionSpace`), and the book page's heart is outside any link. The library only reacts to a click whose target has an `<a>` ancestor, so the heart never lights it; `top-loader.test.tsx` proves it with the real library. A helper with no caller would be speculative (RULES.md).
- **Cart line steppers stay silent.** « + » / « − » / « Retirer » are quick, repeatable toggles with their own pending state (like the heart); a bar per tap would flicker. The cart's suggestion « Ajouter » and every other shared submit path are wrapped: add to cart (and replace after the conflict), « Payer », « Accepter », order cancel and back-to-cart, seller « Publier » / « Enregistrer » (new and edit, withdraw, remove), « Colis prêt », account forms.
- **z-index 1600** (the library's value): `packages/ui` has no z-index scale; dialogs and drawers are `z-50`, so the bar stays above them.
- **Reduced motion**: read with `useSyncExternalStore`; the library reads its settings once on mount, so the loader is keyed on the preference and mounts again when it is known (after hydration): no crawl, no glow, no transition.
- **Same-URL navigation**: the library finishes the bar on every `history.pushState` / `replaceState`, so a push to the current page does not leave it stuck.
- **Overlays light the bar too.** A modal or drawer opens by a URL change (`?modal=…`, `?sheet=…`, `lib/overlays.ts`) through the app router, so the bar runs while Next fetches that address and stops when the overlay is shown. On a slow network that is a real wait, so the bar is honest; signed in, the heart opens nothing and stays silent (browser check). Exempting overlays would need a second router call; not done.
- **Epic 15 not landed**: the story starts from develop as the run orders it. 15-06's studio replaces `listing-form.tsx`; its own submit must use `useTrackLoading` and the app router when it lands (the lint rule refuses a raw router; the publish wrap is a merge note for whoever merges second).

## Test Plan

- Web Vitest: layout mounts the loader; `useNavigate`; `trackLoading`; `stopClick` with a document listener spy; three action call sites wrapped.
- Lint: the rule fires on a fixture and the app is clean.
- Browser check (cdt, Slow 3G at 390 px, 1440 px, reduced motion).

## Acceptance Traceability

1. apps/web/__tests__/top-loader.test.tsx::the root layout mounts exactly one, in the accent token, 3 px, without a spinner
2. apps/web/__tests__/navigation-loading.test.tsx::push: the bar starts first, then the page in the page's language (and ::replace to another language (the language switch): the bar starts, the prefixed address goes as it is)
3. apps/web/__tests__/navigation-loading.test.tsx::a resolved action: start, then done, and the value comes back (and ::a rejected action: the bar still finishes, and the rejection reaches the caller)
4. apps/web/__tests__/lint-router.test.ts::useRouter from next/navigation in a component is an error that names the app's router (and ::the app itself has none left)
5. apps/web/__tests__/top-loader.test.tsx::the heart over a shelf card does not light it; the card's own link does
6. apps/web/__tests__/cart.test.tsx::signed in: puts one copy, then « Livre ajouté à votre panier. » with « Voir » → /cart; apps/web/__tests__/listing-form.test.tsx::a book Binah does not know: title and author only, no hint; apps/web/__tests__/seller-parcels.test.tsx::« Accepter » posts, says so and reads the page again
7. browser proof (cdt, 14/12): 390 px Slow 3G fr and 1440 px en with reduced motion; results in tasks.md `## Result`

## Review findings

### Round 1 — FAIL (full diff) — 1 P1

- [ ] P1 apps/web/components/search/search-drawer-trigger.tsx:16, packages/ui/src/components/tab-bar.tsx:79-83 (via reader-navigation.tsx:94), packages/ui/src/components/top-nav.tsx:300-308 — anchors whose onClick preventDefault()s and opens the search drawer by state: the library ignores defaultPrevented, starts NProgress, and nothing finishes it (bar stuck at ~99 % until the next navigation) — fix: stopClick-style helper (nativeEvent.stopImmediatePropagation) in the three handlers, or done() right after opening the drawer; real-library regression test (click on trigger → isStarted() false); sweep other anchors that preventDefault without changing the URL; restore criterion 5's intent (a click on a link that does not navigate never lights or leaves the bar)
- [ ] P2 apps/web/components/shell/top-loader.tsx:29-30 — target=_blank, modified clicks, hash anchors, same-URL links flash the bar; same-host <a download> sticks it (latent) — fix: showForHashAnchor={false}, guard what the spec says stays dark (or reword spec + Decisions for an accepted flash), guard downloads; tests for each kind
- [ ] P3 apps/web/lib/loading.ts:21 — global done() ends a running navigation's bar early (checkout « Payer » jumps back) — fix: comment, or count pending work
- [ ] P3 parcel-actions.tsx « Accepter », parcel-view.tsx « Colis prêt » — bar ends before router.refresh() data arrives — fix: wrap refresh in a transition tracked by the bar, or record the choice
- [ ] P3 top-loader.tsx:12 — comment says above the toaster, Sonner's z-index is higher — fix: correct the comment
- [ ] P3 top-loader.tsx:41 — reduced-motion remount via key re-patches history.pushState/replaceState — fix: avoid the remount or document it
- [ ] P3 __tests__/top-loader.test.tsx "with reduced motion… (and no crawl)" asserts only box-shadow — fix: assert trickle off / speed 0
- [ ] P3 spec.md criteria all `[ ]` — fix: tick once proven
