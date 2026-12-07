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
