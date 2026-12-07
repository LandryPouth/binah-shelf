# Tasks — Story 01-06

## Status

in progress

## Pre-Implementation

- [x] Read `RULES.md`, `docs/design/ui-rules.md`, this story's `spec.md` and `plan.md`
- [x] Inventory with `node scripts/check-native-elements.mjs`

## Implementation

- [x] Check script + test, wired into `pnpm run lint`
- [x] Missing shadcn primitives added to `packages/ui` (`input-otp`, `input-group`, `table`)
- [x] `<button>` → `Button`
- [x] `<input>` → `Input`/`InputGroup`/`InputOTP`
- [x] `<label>`, `<fieldset>`, `<legend>`, `<table>` → shadcn
- [x] Scrolling areas → `ScrollArea`; `title=` → `Tooltip`

## Validation

- [x] Lint red with a deliberate native element, green once removed
- [x] Commands of `plan.md` green
- [x] Chrome at 1440 and 390 px on changed screens

## Result

What changed (commit `87c7a24`):

- `scripts/check-native-elements.mjs` (+ `.test.mjs`, 5 tests) in `pnpm run lint`: Babel-parses
  `apps/web` and `packages/ui/src` (tests and the shadcn primitives excepted) and names `file:line`
  and the shadcn replacement for a native control, a `title` tooltip (on a DOM element or on
  `Button`/`Input`…), a native picker, `alert/confirm/prompt`, an `overflow-auto|scroll` class.
- Native elements: **110 → 0** — `<button>` 56 → 0, `<input>` 7 → 0, `<label>` 5 → 0,
  `<fieldset>` 12 → 0, `<legend>` 10 → 0, native `<table>` (11 elements) → 0, scrolling areas
  8 → 0, `title=` 1 → 0. None before or after: `<select>`, `<textarea>`, pickers, `alert/confirm/prompt`.
- `packages/ui`: `Button variant="bare"`; new primitives `input-otp`, `input-group`, `table`
  (`shadcn add`); `Rail`, `Overlay` body, `SearchDrawer` idle list, `LiveSearch` results and
  dropdown on `ScrollArea`; `top-nav`, `search-drawer`, `states`, `tap-row`, `back-to-top`,
  `live-search` buttons/inputs on `Button`/`InputGroupInput`.
- `apps/web`: 15 components and pages swapped tag for tag (seller `book-fields`, `copy-fields`,
  `listing-photos` only by tag and import, for the merge with 05-04); `CodeBoxes` on `InputOTP`;
  the sell page's split table on `Table`; the filter rows' hint on `Tooltip`.
- `docs/design/ui-rules.md`: the "jamais d'élément natif" rule and the `bare` variant.

Tests: 3 assertions rewritten to the same strength (filter hint: hover shows the tooltip text,
was the `title`; rail and overlay: the viewport scrolls, was the `overflow-*-auto` class);
`packages/ui/vitest.setup.ts` gains the `ResizeObserver` stub `apps/web` already had.
Every other test unchanged. Phone code tests (type, paste with a space, wrong code then next digit,
Entrée) pass on `InputOTP`.

Lint red/green: a probe `apps/web/components/native-probe.tsx` with `<button type="button">` made
`pnpm run lint` exit 1 with `lint:native: 1 native element(s)… apps/web/components/native-probe.tsx:2
<button> — use Button from @binah/ui`; removed, the check and lint are green.

Browser check (`cdt`, web :3106 + API :8106 on `binah_e0106`, stopped after): home at 1440 (chips
wrap, hero field 15.5 px, no border/padding) and 390 (chip strip scrolls 390/661, no page overflow);
`/sell` table at 1440 (head rule 2:1 with rows, last row ruled, no row hover, cells top-aligned);
`/search?q=le` at 1440 (legends serif 21 px weight 400, price fields mono 13 px, hint tooltip
« Acceptable · défauts décrits » on hover of the disabled row); book page at 1440 (rail scrolls with
snap) and 390 (copy drawer body on ScrollArea, content block); mobile search drawer (idle rows scroll
sideways, middle row shifted, results list), desktop dropdown (listbox in ScrollArea, 760 px, no
horizontal overflow). No console error. Seller and onboarding screens need an account and were
covered by their tests, not in Chrome.

Verify (`timeout 2400 heavy ai-flow verify --story …`, on `87c7a24`):

```text
Harness verify passed, with warnings (spec born in this diff): 4 command(s).
  Coverage: evidence — 4 test file(s) strengthened alongside 40 behavior file(s)
  Scan: no finding on the diff since c9114b1
- [ok] pnpm run typecheck
- [ok] pnpm run test
- [ok] pnpm run lint
- [ok] pnpm run lint:deps
```

Open: the 390 px home shows the shelf's book tops under the chip strip; same with the strip's
`relative` removed, so it is the hero's layout, not this change (not compared against develop in
Chrome). Databases to drop when the branch lands: `binah_e0106`, `binah_e0106_test` (and the e2e
scratch ones `binah_e0106_*_migration_test` if left).

### Rollback Notes

Revert the branch; no data.
