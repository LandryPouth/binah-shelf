# Plan — Story 01-04

## Implementation Context

Likely files: `packages/ui/src/components/{top-nav,tab-bar,seller-nav,site-footer,states,nav-icons}.tsx`, `apps/web/app/(reader)/layout.tsx`, `apps/web/app/(seller)/seller/layout.tsx`, `apps/web/app/(admin)/admin/layout.tsx`, placeholder `page.tsx` files, `apps/web/app/{not-found,error}.tsx`, `apps/web/i18n/*`, `apps/web/messages/fr.json`, `scripts/check-messages.mjs`.

Sources: boards in `## UX`; `~/dev/saas/bethl/apps/web/i18n` (next-intl setup to copy).

Execution mode: `STANDARD`. Scout pre-step: `no`.

Avoid: auth logic, data fetching in layouts.

## Decisions

- Navigation components are presentational (`items`, `active`, `cart.count` props) so apps decide state; the active item comes from `apps/web/lib/navigation.ts` (exact path or whole-segment prefix, query and trailing slash ignored). Labels and hrefs come in as props and the link component through `linkAs`, so `packages/ui` never imports Next.
- One `TabBar` for readers and sellers instead of a separate `SellerTabBar`: the two boards differ only by their items. Rejected: two copies of the same bar.
- The `Sorties` tab and links are left out: events are Phase 2.
- No shop name, avatar, account menu or "Se connecter": shops and auth arrive with epics 02–03, and a hard-coded name would be fake data. The seller bar says "Espace vendeur" alone; "Voir ma boutique" shows only when a storefront href is given.
- Bag count is 0 until epic 07: the "Mon sac" pill shows "0" (accessible name "Mon sac, aucun livre"); the accent count pill of the tab bar (and of "Colis" for sellers) hides at 0 and is read with its label (", 2 livres", "3 à préparer") when shown.
- Footer links only to routes that exist in the MVP list; "Demander un livre", "Tarifs du pilote", "Règles des photos" and "Données personnelles" wait for their pages.
- No shadows: the bars use `border-line`/`ring-line` and backdrop blur; the glass shadow waits for 01-03's shadow tokens.
- One `error.tsx` per group (`(reader)`, `(seller)/seller`, `(admin)/admin`), all re-exporting `components/shell/error-screen.tsx`, so the failing page keeps its shell. The error message is never shown, only the digest as « réf. ».
- `not-found.tsx` renders inside the reader shell (like the `Etats` board).
- Placeholder pages share `components/shell/placeholder-page.tsx`; each names its future content under `pages.<name>` in `fr.json`.
- Missing-key check (`scripts/check-messages.mjs`) parses `useTranslations`/`getTranslations` declarations and their calls; a template-literal key is checked up to its static prefix. Rejected: next-intl's typed `AppConfig`, which catches typos at typecheck but not keys built from a prefix, and does not name the file.
- Navigation follows the "signet" boards (mockup v60, 2026-11-27): the current item carries an accent bookmark (`packages/ui/src/components/signet.tsx`, 12×22 desktop, 10×18 mobile, `animate-bs-signet` token, off under `prefers-reduced-motion`) and a serif italic label (20 / 14.5 px). The signet is a real `aria-hidden` element rather than a `::before`, so tests can find it and it stays inside the token check. The four boards and the signet section of `binah.css` are copied into `docs/design/maquette/`; the rest of the new `binah.css` (messages bubble, alert overlay) is left to its own stories.
- Reader desktop bar: logo, Livres / Libraires, central search form (`GET /search?q=`, serif italic placeholder « Que voulez-vous lire ? »), Vendre, Mon étagère (icon), Mon sac, Mon compte (icon). The delivery-area chip, the avatar and « Se connecter » wait for real data and auth; Sorties (Phase 2) stays out.

## Test Plan

Testing Library with `matchMedia` mocked; a Playwright smoke test (`/`, `/seller`, `/nope`) at 390 and 1440 if Playwright is already wired, else Testing Library only and note it in Result.

## Acceptance Traceability

| # | Criterion | Proof | Note |
| --- | --- | --- | --- |
| 1 | 1440 on `/`: TopNav visible, TabBar not | `apps/web/__tests__/shell.test.tsx::desktop shows top nav` | Test asserts the class contract (`desktop:flex` / `desktop:hidden`); computed display checked in Chrome at 1440 (outside verify). |
| 2 | 390 on `/`: TabBar fixed bottom, current tab `aria-current` | `apps/web/__tests__/shell.test.tsx::mobile shows tab bar with aria-current` | Also `apps/web/__tests__/navigation.test.ts` (active tab per route); position fixed, bottom 830/844 checked in Chrome at 390. |
| 3 | `/seller/*`: seller nav replaces reader nav | `apps/web/__tests__/shell.test.tsx::seller routes use seller nav` | |
| 4 | Unknown URL: 404 state, link home, status 404 | `apps/web/__tests__/states.test.tsx::not found state` | Status 404 is Next's: `curl` on `next dev` returned 404 for `/nope` and `/seller/nope` (outside verify). |
| 5 | Throwing page: error state with retry | `apps/web/__tests__/states.test.tsx::error boundary shows retry` | Tests the boundary component and its `reset`; no route throws on purpose, so the real boundary was not triggered in the browser. |
| 6 | Missing key: `pnpm run lint` fails naming it | `scripts/check-messages.test.mjs::flags missing key: a key used in code but absent from fr.json is named with its file and line` | The CLI test runs the script on a scratch repo and expects exit 1. |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the branch; no data.
