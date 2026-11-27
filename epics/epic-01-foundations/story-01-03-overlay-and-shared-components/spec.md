# Story 01-03 — L'overlay unique et les composants partagés

## User Value

The mockup's way of working — short screens, details opening on tap in a drawer on
mobile and a dialog on desktop, confirmations in a bottom drawer on mobile and a centred modal on desktop — exists once, so
every later screen reuses it instead of building long forms or warning banners.

## Requirements

- `Overlay` (`packages/ui`): one API (`open`, `onOpenChange`, `title`, `description`, `footer`, `children`); renders shadcn `Dialog` above 700 px and `Drawer` (vaul) at ≤ 700 px with the handle, close button hidden until focused, footer buttons stacked full-width in reverse order — as `.overlay/.dialog/.handle` in `binah.css`.
- `AlertOverlay`: `role="alertdialog"`, bottom drawer at ≤ 700 px and centred dialog above (amended 2026-11-27, user decision: no centred modal on mobile), cancel + confirm (confirm may be destructive).
- `TapRow` (key, value, extra, chevron; button or link), `BookCover` (photo, or generated cover: background, motif, title — `.cov` system of `Identite`), `MatchPill` ("94 % pour vous"), `Rail`, `BentoGrid` + `Tile` (`w2..w4`, `h2..h3`, `ink`, `sky`; 2 columns ≤ 700 px), `GlassBar` (fixed bottom bar).
- A development-only gallery `apps/web/app/(dev)/design/page.tsx` showing each component and every overlay state of page « 1b », not reachable in production builds (404).

## Acceptance Criteria

- [x] Given a 390 px viewport, when an `Overlay` opens, then it renders as a bottom drawer with a visible handle and no visible close button (amended 2026-11-28: a close button stays reachable for keyboards and screen readers, shown only when focused).
- [x] Given a 1440 px viewport, when the same `Overlay` opens, then it renders as a centred dialog with a close button.
- [x] Given an open `Overlay`, when Escape is pressed or the backdrop is clicked, then it closes and focus returns to the element that opened it.
- [x] Given a 390 px viewport, when an `AlertOverlay` opens, then it renders as a bottom drawer with `role="alertdialog"`.
- [x] Given a `TapRow` with `onClick`, when activated by keyboard (Enter/Space), then the handler runs.
- [x] Given a `BookCover` without photo, when rendered, then it shows the generated cover with the book title as text.
- [x] Given `NODE_ENV=production`, when `/design` is requested, then the response is 404.

## Edge Cases

- Overlay content taller than the viewport scrolls inside the sheet, never the page behind.
- `prefers-reduced-motion`: no slide/pop animation.
- Viewport resize while open switches mode without losing state.

## UX

Boards: all of page « 1b · Mobile — drawers & modales » (`Recherche-filtres-mobile`, `Livre-recevoir-mobile`, `Checkout-payer-mobile`, `Compte-deconnexion-mobile`, `Vendeur-reglages-numero-mobile`…), `Identite` (photo system), `Accueil-connecte` (bento, match pill, rail). Rules: `docs/design/ui-rules.md`.

## Out of Scope

Navigation bars (01-04); any real feature screen.
