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

- [x] Send the redesigned navigation boards (TopNav, TabBar, SellerNav, SellerTabbar) — received (mockup v60) and applied.

## Result

What changed:

- `scripts/check-messages.mjs` (+ test) wired into `pnpm run lint`: names `file:line ns.key` for every next-intl key absent from `apps/web/messages/fr.json`.
- `packages/ui`: `top-nav`, `tab-bar`, `seller-nav`, `signet`, `site-footer`, `states` (EmptyState, NotFoundState, ErrorState, OfflineState), `nav-icons`, `lib/link.ts`; token `--animate-bs-signet` in `tokens.css`.
- Navigation redrawn on the "signet" boards (mockup v60); `docs/design/ui-rules.md`, `tokens.md` and `maquette/` updated.
- `apps/web`: route groups `(reader)` (`/`, `/search`, `/books/[slug]`, `/stores`, `/stores/[slug]`, `/shelf`, `/cart`, `/account`, `/help`), `(seller)/seller` (`/seller`, `stock`, `orders`, `money`, `settings`), `(admin)/admin`; shells in `components/shell/`; `app/not-found.tsx`; three `error.tsx`; `lib/navigation.ts` (active item by route); copy in `fr.json` (`nav`, `sellerNav`, `adminNav`, `footer`, `states`, `pages`), existing keys untouched. Home and book page moved into `(reader)`; `__tests__/book-page.test.tsx` import path updated only.

Tests: `apps/web/__tests__/{navigation.test.ts,shell.test.tsx,states.test.tsx}`, `packages/ui/src/components/navigation-bars.test.tsx`, `scripts/check-messages.test.mjs`. Playwright is not wired in the repo, so the viewport proofs are Chrome checks, not tests.

Browser check (`cdt`, `next dev` :3104 + API :8104, stopped after):

- 1440 `/`: top bar sticky 71 px, main nav `flex`, tab bar `display: none`, no horizontal scroll, no console error.
- 390 `/`: main nav `none`, tab bar `fixed` 14→376 px, bottom 830 of 844, `Accueil` `aria-current="page"`, no horizontal scroll. Every link/button ≥ 44 px after commit 173394a (logo and footer links were 36/20 px).
- `/books/les-impatientes` 1440: `Livres` active, page inside the shell, footer with "Binah Shelf", slogan and sub-line.
- `/seller/orders` 1440 and `/seller/stock` 390: no reader nav, `Colis` / `Étagère` active.
- `/nope`, `/seller/nope`: HTTP 404 (curl), 404 board at 390 with both buttons.
- Signet navigation (after the v60 boards): 1440 `/books/les-impatientes`: signet at the top of the bar, 12×22, accent, `bs-signet`, label Instrument Serif italic 20 px; search form shown, submitting « amal » lands on `/search?q=amal`. 1440 `/seller/orders`: signet on « Colis ». 390 `/cart` with reduced motion: signet 10×18 at the top of the 68 px tab bar on « Sac », animation `none`, label italic 14.5 px, search form hidden. 390 `/seller/money`: signet on « Argent », animated. No target under 44 px, no horizontal scroll, no console error.
- Offline (simulated `navigator.onLine=false` + `offline` event; CDP offline did not flip `onLine`): dark pill shown above the tab bar (752 < 766), gone on `online`.

Review round 1 fixes and mockup v62 (2026-11-28, `cdt`, `next dev` :3104, stopped after):

- 1440 `/`: bar `data-over`, background and rule transparent; search 560 px wide, centred at 720 of 1440; no border, translucent white fill, 20 px left padding, one icon (the 38 px accent submit « Rechercher »). Scrolled 200 px: glass back (paper 75 %, blur 16 px, rule `line`), 0.3 s; back to the top: transparent again. No horizontal scroll, no console error.
- 1440 `/search`: glass bar, `Livres` and `Chercher` `aria-current="page"`.
- 390 `/`: search form hidden, tab bar Accueil (page) / Chercher / Libraires / Panier / Moi; no target under 44 px (the skip link is 1×1 until focused); no horizontal scroll.
- 390 `/seller/stock`: tab « Livres » `page`.
- `/stores/page-237`: HTTP 404. HTML of `/` holds no seller copy; « Aller au contenu » present.

Gaps against the boards:

- No shadows on the bars or the tab bar (no shadow tokens before 01-03).
- No shop name, avatar, delivery-area chip, "Se connecter", "Sorties" (Phase 2) or dead footer links (see plan Decisions); the account is an icon link to `/account`.
- The error boundary was not triggered by a real throwing route in the browser; proven at component level.

Remaining risks / follow-ups:

- `StateAction` pill classes in `states.tsx` and the « Ajouter un livre » pill overlap 01-03's buttons; unify once 01-03 lands (rule of three).
- The home hero sliding under the transparent bar is for the home story; the bar side is ready (`overlay`).
- Access control for `/seller` and `/admin` must live in pages / Server Actions and the API, not the layouts.
- The missing-key check does not follow a translator destructured or passed as a parameter.
- `pages.*` placeholder copy is replaced story by story as each page is built.

### Rollback Notes

Revert the branch's commits; no data, no migration. The moved home and book pages return to `app/`.
