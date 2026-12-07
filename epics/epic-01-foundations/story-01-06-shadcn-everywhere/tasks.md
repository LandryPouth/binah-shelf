# Tasks — Story 01-06

## Status

done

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

## Review findings

Review round 1 (independent reviewer), all fixed in the review-fix commit:

- **P2-1** `copy-fields.tsx`: a find/replace gave `data-[variant=label]:text-[13px]` to a `<p>` and a
  `Label` that carry no `data-variant`: the read-only quantity title lost its 13 px, the description
  label went 14 px normal. Restored as on `c9114b1` (`mb-2 text-[13px] text-ink-2`, the Label's
  medium weight back). Grep of the whole diff: every other occurrence is on a `FieldLegend
  variant="label"`. Test: `listing-form.test.tsx` « the copy fields keep their 13px titles ».
- **P2-2** `search-filters.tsx`: the filter row's hint was no longer its accessible description.
  Each hinted row now has a permanent `sr-only` hint wired by `aria-describedby`; the Tooltip stays
  for the eye. Test: `search-filters.test.tsx` asserts `toHaveAccessibleDescription("· défauts
  décrits")` on the checkbox, closed tooltip, then the tooltip text.
- **P2-3** `code-boxes.tsx`: after a refused code (caret after the 6th digit) a pasted new code kept
  one digit; a full code pasted over a half-typed one was mixed in. The paste's digits are read in
  the capture phase: six or more replace the boxes whole and are checked; a change bringing six new
  digits after a refused code (autofill) too. Comment fixed. Tests (red before): two
  `phone-code.test.tsx` cases with a real `paste` event (clipboard data).
- **P2-4** `check-native-elements.mjs`: `type="checkbox|radio|range|number"` on `input`/`Input`
  flagged (hint `Checkbox`, `RadioGroup`, `Slider`, `Input inputMode="numeric"`), and a `type={…}`
  the check cannot read (literals and choices between literals pass, e.g. the password field's
  `shown ? "text" : "password"`). The app had none. Test added.
- **P2-5** same script: `.ts`, `.js`, `.mjs`, `.cjs` scanned too (no JSX for `.ts`; `.d.ts`
  skipped). The app had none. Test added.
- **P3-6** same script, bypasses closed: `createElement("button")` (React's or the document's) and
  its props' `title`; `title` through a spread object, on `Link`/`Image` and on any component
  imported from a shadcn primitive module (any name); `<iframe title>` exempt; inline style
  `overflow*: auto|scroll`; `!overflow-auto`, `overflow-auto!`, `[overflow:auto]`; templates and `+`
  joins read whole (literal pieces and ternaries resolved), `overflow-${…}` flagged when unreadable;
  `globalThis.`/`window.`/`self.` dialog boxes (dot or bracket); a local `confirm` only exempts the
  calls in its scope (scope-aware binding resolution, params and shadowed `window` included).
  `title` stays allowed on custom components that take it as a prop (`EmptyState`, `Overlay`,
  `BookCover`…: a heading, not a tooltip). One test per rule.
- **P3-7** `table.tsx`: the wrapper is a horizontal `ScrollArea` (`data-slot="table-container"`
  kept), no native `overflow-x-auto`. Test: `shared-components.test.tsx`.
- **P3-8** `hero.tsx`: the chips' viewport keeps 4 px round them on desktop too (`desktop:px-1`,
  given back by `desktop:-mx-1`): focus ring (2 + 2 offset) and shadow no longer clipped; the phone
  strip unchanged. Test: `home.test.tsx` checks the room.
- **P3-9** filter hints: `TooltipProvider delayDuration={700}`. Test: tooltip absent right after
  the pointer, shown after the delay.
- **P3-10** `Button variant="bare"`: shadcn's focus ring (`focus-visible:ring-3 ring-ring/50`) and
  disabled state (`pointer-events-none opacity-50`) unless its className draws its own (then
  unchanged); a comment on the variant (and `ui-rules.md`) says `bare` is only for custom-drawn
  controls no other variant draws. Tests: `shared-components.test.tsx`.
- **P3-11** `epics/INDEX.md`: back to develop's file plus the 01-06 line only.

Review fixes in `097a6ab`; develop (with story 05-04) merged in `31daa61` without conflict, the
05-04 files pass the native check. Verify after the merge (`timeout 2400 heavy ai-flow verify
--story …`; the first run failed on a stale Prisma client, green after `prisma generate`):

```text
Harness verify passed, with warnings (spec born in this diff): 4 command(s).
- [ok] pnpm run typecheck
- [ok] pnpm run test
- [ok] pnpm run lint
- [ok] pnpm run lint:deps
Evidence: .coding-flow/runs/2026-12-07T04-58-21-158Z-verify.json
```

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

- CI fix: `InputOTP` could report the sixth digit twice before the parent re-rendered, so `CodeBoxes` sent one code twice (CI flake of phone-code « Entrée checks six digits again… », 1/12 locally). A ref now keeps the last code handed to `onComplete`; `__tests__/code-boxes.test.tsx` is red without it.
