# Plan — Story 01-06

## Implementation Context

Likely files: `scripts/check-native-elements.mjs` (+ `.test.mjs`), root `package.json`
(`lint`), `packages/ui/src/components/{input-otp,input-group,table}.tsx` (new, via
`shadcn add` in `packages/ui`), and the files the check lists: `apps/web/components/{search,seller,onboarding,account,home,catalog,stores,storefront,sell,auth}/…`,
`apps/web/app/(reader)/books/[slug]/…`, `packages/ui/src/components/{states,top-nav,search-drawer,live-search,tap-row,back-to-top,overlay,rail}.tsx`.

Search anchors: `node scripts/check-native-elements.mjs` (the list to empty),
`packages/ui/src/components/scroll-area.tsx` (project ScrollArea with `orientation` and
`viewportClassName`), `stores-list.tsx` (an existing horizontal ScrollArea).

Execution mode: `STANDARD`. Scout pre-step: `no`.

Avoid: changing copy, routes, behaviour; story 05-04 runs in parallel on the seller
« Mes livres » components — keep those edits mechanical (tag swap and import only).

Validation focus: existing tests unchanged and green; visual parity in Chrome.

## Technical Notes

- The check parses each file with `@babel/parser` (already a root dev dependency, as
  `check-messages.mjs`), so a multi-line opening tag reads like any other.
- Primitive files are listed by name in `PRIMITIVES`: they are what `shadcn add` wrote.

## Decisions

- Source: owner, *(user-stated, 06/12/2026)* « tous les composants utilisés dans l'app doivent être de shadcn, pas natifs ».
- Scope of "native element": the controls shadcn has a component for (button, input,
  select, textarea, label, fieldset/legend, table, progress, hr, dialog, details/summary,
  option/datalist), `title=` tooltips, native pickers, `alert/confirm/prompt`, and native
  scroll classes. Structural/semantic HTML (`section`, `nav`, `ul`, `form`, `output`, `a`,
  `img`) stays: shadcn has no component for it.
- A check script in `scripts/` (the project's pattern, as `check-tokens`), not an oxlint
  rule: oxlint has no configurable "forbid elements" rule with per-file exceptions.
- `Button variant="bare"` (added to `packages/ui/src/components/button.tsx`): 50 of the 56 native
  buttons are bespoke controls of the boards (chips, text links, photo triggers, rows, round photo
  buttons) that no shadcn variant draws; `bare` renders the shadcn Button (element, `data-slot`,
  ref, props) with only the caller's `className`, so the swap is mechanical and pixel-identical.
  The six that already used `buttonVariants` (`ink`, `outline`, `default`) now pass the variant.
- Search fields use `InputGroupInput` (borderless shadcn input made for a field inside a styled
  container) with `h-auto p-0` and their font size repeated at `md:` (shadcn's Input sets
  `md:text-sm`); the price fields use `Input` with the same reset; labels are `Label` (its `flex`,
  `leading-none`, `font-medium` overridden where the label is visible).
- Legends are `FieldLegend`: its size class is `data-[variant=…]:text-*`, more specific than a
  plain size, so each legend repeats its size with that prefix.
- Fieldsets are `FieldSet className="block …"`: shadcn's `flex flex-col gap-4` would change the
  spacing of every form.
- The one `title=` tooltip (filter rows of the computer column) is a `Tooltip`; its trigger is a
  `span` around the row, since a disabled row (a 0) gets no pointer event and still shows its hint.
  The test asserted the `title` attribute; it now hovers and reads the tooltip (same text).
- `InputOTP` for the six code boxes: `maxLength` is 7 (one more than the code) so a paste with a
  space and the "next digit starts a new code" rule keep working; `change` keeps six digits;
  `pushPasswordManagerStrategy="none"` keeps the boxes in place (and jsdom has no
  `elementFromPoint`); the slot's fake caret is hidden (the board lights the box instead).
- Scrolling areas: vertical ones (overlay body, drawer idle list, live results, desktop dropdown)
  are `ScrollArea className="flex min-h-0 flex-col" viewportClassName="h-auto min-h-0 flex-1
  [&>div]:block!"` (the precedent of `search-filters.tsx`, plus a block content box so a long line
  wraps or truncates instead of widening Radix's `display: table` wrapper). Strips (rail, hero chips,
  suggestions, copy photos) are `orientation="horizontal"`. `Rail` gained `viewportClassName`: its
  callers' margins stay on the area, their padding and scroll padding go on the viewport.
  Suggestions dissolve on a computer (`desktop:contents` on the area, the viewport and its inner box).
- Two tests asserted the class `overflow-x-auto`/`overflow-y-auto`; they now assert the viewport's
  `overflow-x`/`overflow-y: scroll` (what scrolls, not how it was spelled).
- `packages/ui/vitest.setup.ts` gains the `ResizeObserver` stub `apps/web` already has (Radix
  ScrollArea measures with it).
- `shadcn add input-otp input-group table` (`input-otp` dependency); `table.tsx` renamed to
  `bg-mist` (token check). `button.tsx`/`input.tsx`/`textarea.tsx` were not overwritten.
- open-promise: the "0 native elements" claim is bounded by the check's own rule list and
  scope (`apps/web`, `packages/ui/src`), proven by running it.

## Test Plan

- `scripts/check-native-elements.test.mjs` (node --test): each rule red, the exceptions green.
- Existing vitest suites of `apps/web` and `packages/ui` unchanged.
- Lint red/green proof with a deliberate violation, recorded in `## Result`.
- Chrome (`cdt`) at 1440 and 390 px on a few changed screens.

## Acceptance Traceability

- 0 native elements → `scripts/check-native-elements.mjs` run inside `pnpm run lint`
- lint fails on a new native element → `scripts/check-native-elements.test.mjs::flags a native button…` + red/green run in `## Result`
- each rule proven → `scripts/check-native-elements.test.mjs`
- code boxes → `apps/web/__tests__/` phone code tests (existing), `InputOTP`
- suites unchanged → `pnpm run test`
- visual parity → Chrome check in `## Result`

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the branch; no data.
