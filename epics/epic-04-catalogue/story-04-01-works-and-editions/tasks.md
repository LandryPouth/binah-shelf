# Tasks — Story 04-01

## Status

planned

## Pre-Implementation

- [ ] Epic 06 landed on `develop` (it is); merge `develop` into the epic branch
- [ ] Scout: every reader of `isbn`, `publisher`, `publishedYear`, `format`, `pages` (command in `plan.md`)
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing migration test on the old shape (criteria 1–3)
- [ ] Schema, migration with backfill, composite FK, moved CHECKs, `editionsText` trigger and search column
- [ ] Catalog reads: book page edition block, edition label, P5 counts over the work
- [ ] Seed: one edition per book, one work with two editions
- [ ] Web book page label; OpenAPI regenerated

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [ ] Epic 06 suites and search performance test unchanged and green
- [ ] `cdt` at 390 px and 1440 px on the two-edition work

## Human to-do

## Result

### Rollback Notes
