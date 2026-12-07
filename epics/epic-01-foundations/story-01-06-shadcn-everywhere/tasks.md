# Tasks — Story 01-06

## Status

in progress

## Pre-Implementation

- [ ] Read `RULES.md`, `docs/design/ui-rules.md`, this story's `spec.md` and `plan.md`
- [ ] Inventory with `node scripts/check-native-elements.mjs`

## Implementation

- [ ] Check script + test, wired into `pnpm run lint`
- [ ] Missing shadcn primitives added to `packages/ui` (`input-otp`, `input-group`, `table`)
- [ ] `<button>` → `Button`
- [ ] `<input>` → `Input`/`InputGroup`/`InputOTP`
- [ ] `<label>`, `<fieldset>`, `<legend>`, `<table>` → shadcn
- [ ] Scrolling areas → `ScrollArea`; `title=` → `Tooltip`

## Validation

- [ ] Lint red with a deliberate native element, green once removed
- [ ] Commands of `plan.md` green
- [ ] Chrome at 1440 and 390 px on changed screens

## Result

### Rollback Notes

Revert the branch; no data.
