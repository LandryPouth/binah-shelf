# Tasks — Story 12-03

## Status: planned

## Pre-Implementation

- [ ] Story 12-01 landed on `develop`; otherwise stop
- [ ] List the namespaces still in `PENDING_EN_NAMESPACES` and the formatting call sites

## Implementation

- [ ] Failing tests: format module, every-key parity, zone sample in English, metadata alternates
- [ ] `packages/shared/src/format.ts`; call sites moved to it
- [ ] `en.json` zone by zone (glossary in `## Decisions`); hard-coded strings moved to catalogues
- [ ] Localised metadata with `alternates.languages`; `PENDING_EN_NAMESPACES` and the fallback removed

## Validation

- [ ] Commands of `plan.md` green, via `flock ~/.cache/binah-test-db.lock heavy …`
- [ ] `cdt` at 390 px and 1440 px on each zone in `/en`

## Human to-do

- [ ] (before: deploy) Read a sample of English screens (home, book page, account, « Mes livres », the guichet) and the glossary of `## Decisions`; note any word to change

## Result

### Rollback Notes
