# Tasks — Story 01-03

## Status: done

## Pre-Implementation

- [x] Read `RULES.md`, this story's `spec.md` and `plan.md`, and the boards named in `## UX`

## Implementation

- [x] `Overlay` + `AlertOverlay` on shadcn Dialog/Drawer/AlertDialog
- [x] `TapRow`, `BookCover`, `MatchPill`, `Rail`, `BentoGrid`/`Tile`, `GlassBar`
- [x] Dev-only `/design` gallery with page 1b states
- [x] Tests per criterion

## Validation

- [x] Commands of `plan.md` green
- [x] Rendered at 390 px and 1440 px with `cdt`; gaps against the boards written in `## Result` (no screenshot committed)

## Result

What changed:

- `packages/ui`: shadow tokens + Tailwind shadow reset; named radii on button, dialog, alert dialog, drawer; drawer handle as the mockup. New `Overlay`, `AlertOverlay`, `TapRow`, `BookCover`, `MatchPill`, `Rail`/`RailItem`, `BentoGrid`/`Tile`/`TileLabel`, `GlassBar`; hooks `useIsDesktop`, `useReturnFocus`; test helper `setViewport`; `setPointerCapture` stub in `vitest.setup.ts` (jsdom lacks it, vaul calls it).
- `apps/web`: dev-only `/design` gallery (all page-1b overlay states: filtres, recevoir, exemplaire, payer, notifications, adresses, contenu long, déconnexion, changer de numéro) and `__tests__/dev-routes.test.ts`.
- Rules: `RULES.md` and `docs/design/ui-rules.md` — no centred modal on mobile (user decision 2026-11-27); `spec.md` criterion 4 amended.

Browser check (`cdt`, `/design`, 390×844 and 1440×900, text findings, no screenshot committed):

- 390: Overlay = drawer from the bottom, 24 px top radius, handle 44×5, no visible close button (an `sr-only` « Fermer » shows on keyboard focus, added after review round 2), footer column-reverse full width (354 px), focus inside, Escape and backdrop close and focus returns to the row. Long content: the sheet stops at 88 % and scrolls inside, the page behind stays fixed (`body` overflow hidden).
- 390: AlertOverlay = drawer, `role="alertdialog"`, handle, buttons stacked full width with the main action on top, focus trapped (Tab stays inside), Escape returns focus to the opener.
- 1440: Overlay = centred dialog 520 px, radius 22, close button « Fermer », footer row aligned right; AlertOverlay centred 520 px, buttons in a row.
- No console error at either width.
- Fixed during the check: the dialog was 384 px (shadcn `sm:max-w-sm` won over `desktop:max-w-130`) → now 520/680 px; a horizontal scroll inside the drawer body (switch hit area) → `overflow-x-hidden`; `max-h-[88%]` lost to vaul's direction class → scoped to the bottom direction.

Gaps against the boards:

- Mockup alert on mobile is centred (`Compte-deconnexion-mobile`); built as a drawer per the new rule.
- Buttons are 16 px radius (`radius-button`), the mockup `.btn` is a pill.
- `ink` / `sky` tiles use `accent-deep` / `accent-soft` instead of the mockup's ink and raw `#EAF1FA`.

Validation: `vitest` packages/ui 28/28, apps/web dev-routes 2/2, `tsc`, `oxlint`, `lint:tokens` green; `next build` + `next start` → `/design` 404. Verify: see the report.

### Rollback Notes

## Human to-do

- [ ] Confirm the two token choices that differ from the mockup: buttons at 16 px radius (mockup: pill) and the `ink`/`sky` tile colours.
- [ ] Update the board `Compte-deconnexion-mobile` in the mockup if it should show the confirmation as a drawer, as the new rule says.
