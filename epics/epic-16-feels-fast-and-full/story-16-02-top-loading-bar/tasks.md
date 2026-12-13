# Tasks — Story 16-02

## Status: planned

## Pre-Implementation

- [ ] Epic 15 landed on `develop` (check with `ai-flow status`)
- [ ] Read `spec.md`, `plan.md`, the epic index

## Implementation

- [ ] Add `nextjs-toploader`, mount it in the root layout with the accent token
- [ ] `useNavigate`, `trackLoading`, `stopClick` with red tests first
- [ ] Move every `router.push|replace` to `useNavigate`; the lint restriction
- [ ] Move inert clicks inside links to `stopClick`
- [ ] Wrap the shared submit paths with `trackLoading`

## Validation

- [ ] Commands of `plan.md` green, through `binah-heavy ai-flow verify --story`
- [ ] Browser at 390 px (Slow 3G) and 1440 px via `binah-heavy binah-serve` and `cdt`

## Human to-do

## Result
