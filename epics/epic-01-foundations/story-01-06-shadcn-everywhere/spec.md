# Story 01-06 — Des composants shadcn partout, jamais natifs

## User Value

Every control of the app is a shadcn component from `packages/ui`, so buttons, fields,
labels, tables and scrolling areas look and behave the same everywhere and a new screen
cannot drift back to a hand-styled native element: a check refuses it.

Source: owner's decision, *(user-stated, 06/12/2026)* « tous les composants utilisés dans
l'app doivent être de shadcn, pas natifs » — Trello card gdbXX959.

## Requirements

- Inventory on `develop` at `c9114b1` (`node scripts/check-native-elements.mjs`): 110
  native elements in `apps/web` and `packages/ui/src` outside the shadcn primitives —
  56 `<button>`, 7 `<input>`, 5 `<label>`, 12 `<fieldset>`, 10 `<legend>`, one native
  `<table>` (11 elements), 8 native scrolling areas (`overflow-auto`), 1 `title=` tooltip.
  No native `<select>`, `alert/confirm/prompt`, date or colour picker.
- `<button>` → `Button` (closest variant/size, layout classes in `className`).
- `<input>` → `Input` / `InputGroup` (search bars, price, file); the phone code boxes →
  `InputOTP` (shadcn primitive added to `packages/ui`).
- `<label>` → `Label`/`FieldLabel`; `<fieldset>`/`<legend>` → `FieldSet`/`FieldLegend`;
  `<table>` → shadcn `Table` (added to `packages/ui`).
- Scrolling areas (`overflow-auto`) → `ScrollArea` (`orientation="horizontal"` for strips).
- `title=` tooltip → `Tooltip`.
- `scripts/check-native-elements.mjs` (+ test), wired into `pnpm run lint`, fails on a
  native control, a `title=` on a DOM element, a native picker, `alert/confirm/prompt`, or
  an `overflow-auto|scroll` class, in `apps/web` and `packages/ui/src`, the shadcn
  primitives of `packages/ui/src/components` excepted.

## Acceptance Criteria

- [x] Given `apps/web` and `packages/ui/src` outside the shadcn primitives, when `node scripts/check-native-elements.mjs` runs, then it reports 0 native elements (110 on `c9114b1`).
- [x] Given a file with a deliberate native `<button>` in `apps/web`, when `pnpm run lint` runs, then it fails naming the file, line and the shadcn replacement; once removed, lint is green.
- [x] Given the check's test, when `node --test scripts/check-native-elements.test.mjs` runs, then it proves each rule (native control, `title=`, picker, dialog box, overflow scroll) fails and the primitives, structural elements and a locally declared `confirm()` pass.
- [x] Given the phone code step, when the reader types or pastes a 6-digit code, then the same code is submitted, with `InputOTP` and the same accessible name.
- [x] Given the existing web and ui test suites, when `pnpm run test` runs, then every test passes unchanged in what it asserts (role and name queries still find their element).
- [x] Given the home, a book page, the search filters and the seller book form at 1440 px and 390 px, when they render, then they match the mockup and tokens as before (checked in Chrome), with no horizontal scrollbar added.

## Edge Cases

- `Button` brings base classes (`inline-flex`, `whitespace-nowrap`, border, focus ring):
  bespoke buttons (chips, text links, image triggers, rows) override them in `className`
  so their look stays; `disabled` and `aria-disabled` keep their behaviour.
- `ScrollArea` puts content inside a viewport: a strip that used `snap-x` or `*:` child
  selectors keeps them on the viewport/content, and a drawer body still scrolls under vaul.
- A hidden file `<input type="file">` becomes `Input type="file"`: still hidden, still
  opened by its button.

## UX

No visible change: same labels, same accessible names, same focus order, same keyboard
behaviour. Boards: whatever each touched screen already reproduces (`docs/design/maquette`).

## Out of Scope

- Structural and semantic elements (`section`, `nav`, `ul`, `form`, `output`, `a`, `img`):
  shadcn has no component for them.
- New behaviour or redesign of any screen.
