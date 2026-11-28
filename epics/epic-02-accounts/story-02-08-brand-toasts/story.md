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

- [ ] Given any page, when the app calls sonner's `toast.info(message, { description })`, then a toast appears top-centre on desktop and at the top on mobile: the logo mark, white, in a blue (accent) tile, then « Binah Shelf », the message and the description, on the surface colour.
- [ ] Given `toast.success`, `toast.error`, `toast.warning`, when they show, then the tile is green (ok), red (danger) and ink, the logo always inside it; a loading toast shows a spinner in an ink tile.
- [ ] Given a toast, when it is read by a screen reader or the keyboard, then sonner's live region announces it, its close button has the French label « Fermer », and its action button (if any) is reachable with Tab.
- [ ] Given the app, when it renders, then one Toaster is mounted once in the root layout, and every colour comes from the tokens (`check-tokens` passes).

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Result
