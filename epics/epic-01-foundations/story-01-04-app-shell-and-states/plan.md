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
- Bag count is 0 until epic 07: the "Mon panier" pill shows "0" (accessible name "Mon panier, aucun livre"); the accent count pill of the tab bar (and of "Colis" for sellers) hides at 0 and is read with its label (", 2 livres", "3 à préparer") when shown.
- Footer links only to routes that exist in the MVP list; "Demander un livre", "Tarifs du pilote", "Règles des photos" and "Données personnelles" wait for their pages.
- No shadows: the bars use `border-line`/`ring-line` and backdrop blur; the glass shadow waits for 01-03's shadow tokens.
- One `error.tsx` per group (`(reader)`, `(seller)/seller`, `(admin)/admin`), all re-exporting `components/shell/error-screen.tsx`, so the failing page keeps its shell. The error message is never shown, only the digest as « réf. ».
- `not-found.tsx` renders inside the reader shell (like the `Etats` board).
- Placeholder pages share `components/shell/placeholder-page.tsx`; each names its future content under `pages.<name>` in `fr.json`.
- Missing-key check (`scripts/check-messages.mjs`) parses each file with `@babel/parser` (root dev dependency, already in the lockfile through the toolchain; TypeScript 7 has no JS parser API): translators are resolved per function scope, hooks imported under an alias are followed, calls split over lines read like others. A template key is checked up to its static prefix; a key or namespace it cannot read fails, unless the line above says `// check-messages-ignore: <why>` (reason required) — used once, in `placeholder-page.tsx`, whose keys `states.test.tsx` renders for every page. Known limit: a translator destructured or passed as a parameter is not followed. Rejected: next-intl's typed `AppConfig`, which catches typos at typecheck but not keys built from a prefix, and does not name the file.
- Navigation follows the "signet" boards (mockup v60, 2026-11-27): the current item carries an accent bookmark (`packages/ui/src/components/signet.tsx`, 12×22 desktop, 10×18 mobile, `animate-bs-signet` token, off under `prefers-reduced-motion`) and a serif italic label (20 / 14.5 px). The signet is a real `aria-hidden` element rather than a `::before`, so tests can find it and it stays inside the token check. The four boards and the signet section of `binah.css` are copied into `docs/design/maquette/`; the rest of the new `binah.css` (messages bubble, alert overlay) is left to its own stories.
- Reader desktop bar (mockup v64, 2026-11-28, user request: the v62 translucent search was invisible on the paper): three columns, the search at the exact centre (`grid-cols-[1fr_560px_1fr]`). Left unchanged (logo, Livres / Libraires with the signet). Centre: the search is a white « island », 52 px, no border, lifted by the new `shadow-float` token (`shadow-float-hover` on hover; added next to 01-03's shadow tokens), a 2 px accent ring on focus, a serif italic 19 px placeholder and one round 42 px submit button (mockup v67, replacing v64's separate `/` key hint and accent button): at rest it shows « / » (mono 16 px) on `mist` in `muted`, `aria-label` « Rechercher », `aria-keyshortcuts="/"`; once the search is active (focused, by the shortcut too, or holding text: React state from the form's focus/blur and the field's input) the « / » turns away (rotate 90°, scale .6, fade) and the magnifier turns in (from -90°, scale .6) on an accent disc, white, `accent-strong` on hover; 220–300 ms, cut under reduced motion. The accent is set from that state rather than a `data-active:` variant, which check-tokens' `shadcn-rename` rule reads as a shadcn hover surface. It looks the same over the hero and elsewhere. « / » focuses it (`hooks/use-slash-focus.ts`) unless the person is already typing in a field or holds a modifier. Right: « Vendre » as a text link, then a white capsule with the same shadow (52 px, 5 px padding): Mon étagère, Panier (accent pill with the count in serif, hidden at 0, label « Mon panier, vide » / « Mon panier, N livre(s) »), a hairline, Mon compte; 44 px buttons, `mist` on hover (the mockup's `paper-2` has no token). Mobile: the capsule has no surface nor shadow. The bar's bottom edge is 01-03's `shadow-bar` instead of a `border-line` rule (seller and admin bars too). The avatar and « Se connecter » wait for auth; Sorties (Phase 2) stays out.
- Home bar over the hero (2026-11-28, user request, as on bethl): `TopNav overlay` on `/` has no surface and no rule while the page is at its top (`data-over`), so it reads as one block with the hero; past 8 px of scroll (`hooks/use-scrolled.ts`, `useSyncExternalStore`, server snapshot "not scrolled") the glass and the rule come back, in a 300 ms transition cut under reduced motion. The home is still a placeholder: the hero that will slide under the bar (`-mt` of the bar's height) belongs to the home story.
- Home bar search waits for the hero's (mockup v66, 2026-11-28, user request): on the home page the bar's search is hidden (`aria-hidden`, `inert`, not focusable) while the hero search is visible, and appears (fade and a 6 px slide, 250 ms, cut under reduced motion) once the bottom of the hero search has gone under the bar. Watched with an `IntersectionObserver` whose top margin is the bar's 70 px (`hooks/use-hero-search.ts`); meanwhile « / » focuses the hero's field. Generic: the hero marks its search `data-hero-search`; the home is still a placeholder with no hero search, so today the bar's search shows at once on `/` too (tested both ways). Other pages never hide it.
- `aria-current`: `"page"` only on the item's own page, `"true"` on a page inside its section (a book under Livres / Chercher; shelf and help under Moi), through `currentAttr` and a `currentPath` prop. On desktop the shelf, bag and account icons are marked on their page.
- Accessibility: placeholder pages and the 404 carry the page's `h1` (`level` prop of the states, `h2` by default inside a page); a « Aller au contenu » skip link opens every shell; links and buttons of the shell show an accent `focus-visible` ring (`lib/focus.ts`).
- `/stores/<slug>` is a real 404 (`notFound()`) until epic 03 brings shops; it no longer answers 200 for any address.
- The browser receives only the message groups its client components read (`lib/client-messages.ts`, `components/shell/client-messages.tsx`): `app, shell, nav, states` everywhere, `sellerNav` instead of `nav` under `/seller`. Server components still read every message on the server. Checked on `next dev`: the HTML of `/` holds no seller copy.
- `/admin` is `noindex`. Access control for `/seller` and `/admin` must live in each page / Server Action and in the API (epics 02–03, 10), not in the layouts: a layout does not run again on client-side navigation.
- Copy decisions of the user (2026-11-28): « panier » everywhere (« Mon panier », tab « Panier », never « sac »); the error page says « Rien n’a été validé pendant l’erreur. Réessayez, ou revenez à l’accueil. » instead of promising that orders and money are untouched; the seller's stock is « Mes livres » (tab « Livres »), « Mon étagère » stays the reader's wish list. Mockup copies in `docs/design/maquette/` follow (Nav, Tabbar, SellerNav, SellerTabbar, Etats, Main, Vendeur-stock, Vendeur-stock-mobile, Vendeur-ajout, signet section of `binah.css`).
- Motion tokens: `lint:tokens` now fails when an `--animate-bs-*` token is missing from the `prefers-reduced-motion` block (`findMotionGaps`). The 44 px targets stay proven in Chrome only (no CSS layout in jsdom).
- Buttons unified with 01-03 (P2-9, after its merge): the state actions use `buttonVariants` (`ink` variant added to 01-03's `button.tsx` for the dark action, `default` for accent, `outline` for the line one) at the boards' 48 / 46 px height, and « Ajouter un livre » uses `buttonVariants` too. They take 01-03's `radius-button` (16 px), as its decision chose over the mockup's pill. `navLinkClass`/`iconButtonClass` of `top-nav.tsx` are bar items, not buttons, and stay.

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

## Review findings

### Round 1

Verdict: PASS (no P0/P1), 10 P2. Fresh adversarial reviewer, `fd73e02...HEAD`, 14/17 mutations killed.

- P2-1 Missing-key check let real cases through: multi-line calls, a dynamic key with no static prefix, two `t` in one file (last declaration wins), aliased hooks. → AST rewrite (Decisions). Fixed, 10 new tests.
- P2-2 The CLI test's scratch dir was not removed when an assertion failed. → `try/finally`. Fixed.
- P2-3 `aria-current="page"` on a link that is not the current page (Livres on a book, Moi on /shelf); desktop never marked bag/shelf/account. → `currentAttr`, `currentPath`. Fixed, tested.
- P2-4 No `h1`, no skip link, focus ring left to the browser. → `level`, `SkipLink`, `focusRing`. Fixed, tested.
- P2-5 `/stores/<anything>` answered 200. → `notFound()`. Fixed, tested (and 404 on `next dev`).
- P2-6 No test for the seller pill at 0 (M12). → test added.
- P2-7 No test for the signet under reduced motion (M11) nor the 44 px targets (M15). → `findMotionGaps` in `lint:tokens` (kills M11); 44 px recorded as browser-only.
- P2-8 Copy: panier/sac, « Mon étagère » twice, an error promise it cannot check, « Les étagères de Yaoundé ». → raised to the user; decisions applied (Decisions, 2026-11-28). « Les étagères de Yaoundé » kept (mockup copy).
- P2-9 Button classes duplicate 01-03's. → fixed after 01-03 merged: `buttonVariants` (see Decisions).
- P2-10 The whole `fr.json` was sent to every page. → per-segment client messages. Fixed, tested.

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the branch; no data.
