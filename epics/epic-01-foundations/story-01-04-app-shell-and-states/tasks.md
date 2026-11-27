# Tasks — Story 01-04

## Status

in-progress

## Pre-Implementation

- [x] Read `RULES.md`, this story's `spec.md` and `plan.md`, and the boards named in `## UX`

## Implementation

- [x] Navigation components + footer (`TopNav`, `SellerNav`, one shared `TabBar`, `SiteFooter`; see plan Decisions)
- [x] Route groups and placeholder pages
- [x] States and `not-found`/`error`
- [x] next-intl + `fr.json` + messages check

## Validation

- [x] Commands of `plan.md` green (typecheck, lint incl. `check-tokens` and `check-messages`, `lint:deps`, tests)
- [x] Rendered at 390 px and 1440 px with `cdt`; gaps against the boards written in `## Result` (no screenshot committed)

## Human to-do

- Send the redesigned navigation boards (TopNav, TabBar, SellerNav, SellerTabbar) so the bars' look can follow them; the structure, props and tests are ready.

## Result

What changed:

- `scripts/check-messages.mjs` (+ test) wired into `pnpm run lint`: names `file:line ns.key` for every next-intl key absent from `apps/web/messages/fr.json`.
- `packages/ui`: `top-nav`, `tab-bar`, `seller-nav`, `site-footer`, `states` (EmptyState, NotFoundState, ErrorState, OfflineState), `nav-icons`, `lib/link.ts`.
- `apps/web`: route groups `(reader)` (`/`, `/search`, `/books/[slug]`, `/stores`, `/stores/[slug]`, `/shelf`, `/cart`, `/account`, `/help`), `(seller)/seller` (`/seller`, `stock`, `orders`, `money`, `settings`), `(admin)/admin`; shells in `components/shell/`; `app/not-found.tsx`; three `error.tsx`; `lib/navigation.ts` (active item by route); copy in `fr.json` (`nav`, `sellerNav`, `adminNav`, `footer`, `states`, `pages`), existing keys untouched. Home and book page moved into `(reader)`; `__tests__/book-page.test.tsx` import path updated only.

Tests: `apps/web/__tests__/{navigation.test.ts,shell.test.tsx,states.test.tsx}`, `scripts/check-messages.test.mjs`. Playwright is not wired in the repo, so the viewport proofs are Chrome checks, not tests.

Browser check (`cdt`, `next dev` :3104 + API :8104, stopped after):

- 1440 `/`: top bar sticky 71 px, main nav `flex`, tab bar `display: none`, no horizontal scroll, no console error.
- 390 `/`: main nav `none`, tab bar `fixed` 14→376 px, bottom 830 of 844, `Accueil` `aria-current="page"`, no horizontal scroll. Every link/button ≥ 44 px after commit 173394a (logo and footer links were 36/20 px).
- `/books/les-impatientes` 1440: `Livres` active, page inside the shell, footer with "Binah Shelf", slogan and sub-line.
- `/seller/orders` 1440 and `/seller/stock` 390: no reader nav, `Colis` / `Étagère` active.
- `/nope`, `/seller/nope`: HTTP 404 (curl), 404 board at 390 with both buttons.
- Offline (simulated `navigator.onLine=false` + `offline` event; CDP offline did not flip `onLine`): dark pill shown above the tab bar (752 < 766), gone on `online`.

Gaps against the boards:

- Navigation look is provisional: a redesign is coming (see Human to-do).
- No shadows on the bars or the tab bar (no shadow tokens before 01-03).
- No shop name, avatar, account menu, "Se connecter", "Sorties" (Phase 2) or dead footer links (see plan Decisions).
- The error boundary was not triggered by a real throwing route in the browser; proven at component level.

Remaining risks / follow-ups:

- `StateAction` pill classes in `states.tsx` overlap 01-03's buttons; unify once 01-03 lands (rule of three).
- `pages.*` placeholder copy is replaced story by story as each page is built.

### Rollback Notes

Revert the branch's commits; no data, no migration. The moved home and book pages return to `app/`.
