# Story 02-08 — Des toasts aux couleurs de Binah Shelf

Asked by the human on 28/11/2026: « fais des toast custom pour cette app. Le bleu étant la couleur dominante, il faut un toast info bleu (et le logo doit être dans le toast) ». Story 02-02 (sign-out) and the following ones need them to confirm what happened.

## Status

planned

## Context

- `packages/ui/src/components/sonner.tsx`: the stock shadcn Toaster, mounted nowhere yet.
- `packages/ui/src/components/logo.tsx`: the logo (`variant="mono"` draws the mark in `currentColor`).
- Tokens only (`packages/ui/src/styles/tokens.css`): accent blue, ok green, danger red, ink.
- No board in the mockup: the toast follows the overlay grammar (surface, line border, soft shadow, radius from the tokens).
- Execution mode: `QUICK`.
- Avoid: a raw colour, a second toast library, changing how the app calls `toast()`.

## Acceptance Criteria

- [x] Given any page, when the app calls sonner's `toast.info(message, { description })`, then a toast appears top-centre on desktop and at the top on mobile: the logo mark, white, in a blue (accent) tile, then « Binah Shelf », the message and the description, on the surface colour.
- [x] Given `toast.success`, `toast.error`, `toast.warning`, when they show, then the tile is green (ok), red (danger) and ink, the logo always inside it; a loading toast shows a spinner in an ink tile.
- [x] Given a toast, when it is read by a screen reader or the keyboard, then sonner's live region announces it, its close button has the French label « Fermer », and its action button (if any) is reachable with Tab.
- [x] Given the app, when it renders, then one Toaster is mounted once in the root layout, and every colour comes from the tokens (`check-tokens` passes).

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Result

- `packages/ui/src/components/sonner.tsx`: the stock Toaster becomes Binah Shelf's, following the toaster of the human's other project: sonner unstyled, the logo mark (new `LogoMark`, mono) white in a tile — accent blue for info, ok green, danger red, ink for a warning or a wait (spinner) — then « Binah Shelf » (CSS `before:`), the message and the description, on a near-opaque frosted surface (`bg-surface/95`, `shadow-glass`, blur). Top-centre, 16 px from the sides on mobile, below the safe area. Close button « Fermer », region « Notifications ». The app keeps calling `toast.info(…)`.
- Mounted once in `apps/web/app/layout.tsx`; a « Toasts » section in the dev gallery `/design` fires each kind.
- `sonner.test.tsx` (6 tests): tile colour and logo per kind, brand line, message and description, spinner, French close label, action button, live region.
- Checked in Chrome (2026-11-28): at 1440 px info, success and error show their tile and text; at 390 px the toast sits 16 px from each side, 12 px from the top, no horizontal scroll, « Voir » reachable. No console error.
- No toast board in the mockup before this story; one is added to the design artifact (Toasts board).
