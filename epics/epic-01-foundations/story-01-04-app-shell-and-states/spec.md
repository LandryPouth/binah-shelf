# Story 01-04 — Navigation, pied de page, routes et états

## User Value

The app has its frame: a reader sees the mockup's top bar on desktop and thumb tab
bar on mobile, a seller sees the seller bar, and every route of the MVP exists with
a proper empty, error, offline or 404 state — so feature epics only fill pages.

## Requirements

- `TopNav` and `TabBar` (reader), `SellerNav` and `SellerTabBar` (seller) in `packages/ui`, from their boards; active item by route; cart badge prop.
- Footer with logo, "Binah Shelf", slogan and sub-line (see `ui-rules.md`).
- Route groups per dossier §13.4: `(reader)` — `/`, `/search`, `/books/[slug]`, `/stores`, `/stores/[slug]`, `/shelf`, `/cart`, `/account`, `/help`; `(seller)` — `/seller/*`; `(admin)` — `/admin`. Each placeholder page shows an `EmptyState` with its future content named, in French.
- `EmptyState`, `ErrorState`, `OfflineState`, `not-found.tsx`, `error.tsx` from the `Etats` board.
- next-intl with `fr` messages in `apps/web/messages/fr.json`; all copy of this story there; a missing key fails `lint`.

## Acceptance Criteria

- [ ] Given a 1440 px viewport on `/`, when the page loads, then `TopNav` is visible and `TabBar` is not.
- [ ] Given a 390 px viewport on `/`, when the page loads, then `TabBar` is fixed at the bottom with the current tab marked `aria-current="page"`.
- [ ] Given any `/seller/*` route, when it loads, then the seller navigation replaces the reader navigation.
- [ ] Given an unknown URL, when it is opened, then the 404 state of the `Etats` board is shown with a link home and status 404.
- [ ] Given a page component that throws, when it renders, then `error.tsx` shows the error state with a retry button.
- [ ] Given a message key used in code but absent from `fr.json`, when `pnpm run lint` runs, then it fails naming the key.

## Edge Cases

- Tab bar respects `env(safe-area-inset-bottom)`.
- Visible text never says "BiShlf" (logo only).

## UX

Boards: `Nav`, `Tabbar`, `SellerNav`, `SellerTabbar`, `Etats`, `Etats-mobile`, footer of `Main`.

## Out of Scope

Auth-dependent items (account menu, sign-in state) — epic 02 fills them; cart count is a prop.
