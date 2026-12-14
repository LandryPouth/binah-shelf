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
- **`stopClick` added at review round 1** (`packages/ui/src/lib/stop-click.ts`; the first cut left it out, which shrank criterion 5). The heart is still laid beside its card's link, so it needs none; but the phone's search entries (dock « Chercher », hero pill, bar magnifier) are links whose click opens the search drawer by state, and the library ignores `defaultPrevented`: it started the bar and no navigation ever finished it. Those three handlers now hold their click with `stopClick` (`preventDefault` + `nativeEvent.stopImmediatePropagation`), so the click never reaches the document. Sweep: the only other anchor that calls `preventDefault` is a social sign-in link on a second tap while the page is already leaving for the provider: a real navigation follows, nothing to hold.
- **Links the spec keeps dark** (review round 1, P2): a document listener added in a layout effect, so ahead of the library's (passive effect), stops the click before the library when it opens a new tab or window (modifier key, `target` other than `_self`), a download, or the page's own address (a hash on it included); `showForHashAnchor={false}` as well. The library would otherwise flash the bar on these, and start it for good on a same-host download.
- **Cart line steppers stay silent.** « + » / « − » / « Retirer » are quick, repeatable toggles with their own pending state (like the heart); a bar per tap would flicker. The cart's suggestion « Ajouter » and every other shared submit path are wrapped: add to cart (and replace after the conflict), « Payer », « Accepter », order cancel and back-to-cart, seller « Publier » / « Enregistrer » (new and edit, withdraw, remove), « Colis prêt », account forms.
- **z-index 1600** (the library's value): `packages/ui` has no z-index scale; dialogs and drawers are `z-50`, so the bar stays above them.
- **Reduced motion**: read with `useSyncExternalStore`; the library reads its settings once on mount, so the loader mounts only once hydrated, with the preference already known (no remount at hydration since review round 1), and is keyed on it for a change while the page is open: no crawl, no glow, no transition. Such a remount wraps `history.pushState` / `replaceState` again (the library never unwraps them): harmless, finishing twice is finishing once.
- **One bar for the page** (review round 1, P3): `trackLoading`'s `done` is NProgress's global one, so an action settling during a link's navigation finishes that bar too, and after « Payer » the bar goes back to its start when `router.push` follows. Accepted and written in `lib/loading.ts`: counting pending work is more than the owner asked for.
- **A refresh after an action keeps the bar** (review round 1, P3): `useRefreshWithLoading()` (`lib/loading.ts`) runs `router.refresh()` in a transition and finishes the bar when it ends, used after « Accepter » and « Colis prêt », where the server's new page is the slow half.
- **Same-URL navigation**: the library finishes the bar on every `history.pushState` / `replaceState`, so a push to the current page does not leave it stuck.
- **Overlays light the bar too.** A modal or drawer opens by a URL change (`?modal=…`, `?sheet=…`, `lib/overlays.ts`) through the app router, so the bar runs while Next fetches that address and stops when the overlay is shown. On a slow network that is a real wait, so the bar is honest; signed in, the heart opens nothing and stays silent (browser check). Exempting overlays would need a second router call; not done.
- **Epic 15 not landed**: the story starts from develop as the run orders it. 15-06's studio replaces `listing-form.tsx`; its own submit must use `useTrackLoading` and the app router when it lands (the lint rule refuses a raw router; the publish wrap is a merge note for whoever merges second).

## Test Plan

- Web Vitest: layout mounts the loader; the app router; `trackLoading`; `stopClick` on the search entries with the real loader and a document listener spy; dark links; three action call sites wrapped; the tracked refresh.
- Lint: the rule fires on a fixture and the app is clean.
- Browser check (cdt, Slow 3G at 390 px, 1440 px, reduced motion).

## Acceptance Traceability

1. apps/web/__tests__/top-loader.test.tsx::the root layout mounts exactly one, in the accent token, 3 px, without a spinner
2. apps/web/__tests__/navigation-loading.test.tsx::push: the bar starts first, then the page in the page's language (and ::replace to another language (the language switch): the bar starts, the prefixed address goes as it is)
3. apps/web/__tests__/navigation-loading.test.tsx::a resolved action: start, then done, and the value comes back (and ::a rejected action: the bar still finishes, and the rejection reaches the caller)
4. apps/web/__tests__/lint-router.test.ts::useRouter from next/navigation in a component is an error that names the app's router (and ::the app itself has none left)
5. apps/web/__tests__/top-loader.test.tsx::the heart over a shelf card does not light it; the card's own link does (and ::the phone's search entries open the drawer and never light it (review round 1, P1), ::new tabs, modified clicks, downloads, hash links and the current address never light it (review round 1, P2); packages/ui/src/components/navigation-bars.test.tsx::a tab with `onOpen` opens its dialog instead of its page; a modified click still opens the page, packages/ui/src/components/live-search.test.tsx::at 390 px, the search icon is only a trigger: it opens the search drawer with the field inside)
6. apps/web/__tests__/cart.test.tsx::signed in: puts one copy, then « Livre ajouté à votre panier. » with « Voir » → /cart; apps/web/__tests__/listing-form.test.tsx::a book Binah does not know: title and author only, no hint; apps/web/__tests__/seller-parcels.test.tsx::« Accepter » posts, says so and reads the page again
7. browser proof (cdt, 14/12): 390 px Slow 3G fr and 1440 px en with reduced motion; results in tasks.md `## Result`

## Review findings

### Round 1 — FAIL (full diff) — 1 P1

- [x] P1 apps/web/components/search/search-drawer-trigger.tsx:16, packages/ui/src/components/tab-bar.tsx:79-83 (via reader-navigation.tsx:94), packages/ui/src/components/top-nav.tsx:300-308 — anchors whose onClick preventDefault()s and opens the search drawer by state: the library ignores defaultPrevented, starts NProgress, and nothing finishes it (bar stuck at ~99 % until the next navigation) — fix: stopClick-style helper (nativeEvent.stopImmediatePropagation) in the three handlers, or done() right after opening the drawer; real-library regression test (click on trigger → isStarted() false); sweep other anchors that preventDefault without changing the URL; restore criterion 5's intent (a click on a link that does not navigate never lights or leaves the bar)
- [x] P2 apps/web/components/shell/top-loader.tsx:29-30 — target=_blank, modified clicks, hash anchors, same-URL links flash the bar; same-host <a download> sticks it (latent) — fix: showForHashAnchor={false}, guard what the spec says stays dark (or reword spec + Decisions for an accepted flash), guard downloads; tests for each kind
- [x] P3 apps/web/lib/loading.ts:21 — global done() ends a running navigation's bar early (checkout « Payer » jumps back) — fix: comment, or count pending work
- [x] P3 parcel-actions.tsx « Accepter », parcel-view.tsx « Colis prêt » — bar ends before router.refresh() data arrives — fix: wrap refresh in a transition tracked by the bar, or record the choice
- [x] P3 top-loader.tsx:12 — comment says above the toaster, Sonner's z-index is higher — fix: correct the comment
- [x] P3 top-loader.tsx:41 — reduced-motion remount via key re-patches history.pushState/replaceState — fix: avoid the remount or document it
- [x] P3 __tests__/top-loader.test.tsx "with reduced motion… (and no crawl)" asserts only box-shadow — fix: assert trickle off / speed 0
- [x] P3 spec.md criteria all `[ ]` — fix: tick once proven

### Round 2 — PASS (full diff, round 1 re-check) — 0 P1

- [x] P3 tasks.md:13-15 — stale lines (stopClick not needed, no inert clicks) and old verify — fix: rewrite, verify at closure
- [x] P3 apps/web/__tests__/top-loader-mock.ts:17-22 — wrapped() cannot catch a late start — fix: hold the fake fetch pending, assert start called and done not, then resolve and assert done — done: `answered()` holds the answer one microtask and records whether the bar runs; a late-start mutant of « Publier » fails
- [x] P3 apps/web/.oxlintrc.json — `next/dist/client/components/navigation` and `next/compat/router` pass the raw-router rule — fix: add both paths
- [x] P3 apps/web/components/shell/top-loader.tsx:35 — target="_self" flashes — fix: treat _self like no target, with a test — done: the click drops `target="_self"` before the library reads it; test red then green
- [x] P3 spec.md:36 — browser criterion: search entries at full speed, magnifier by direct click in dev — fix: say so in the criterion or Decisions — done: noted in the criterion
