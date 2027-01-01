# Tasks — Story 08-18

## Status: planned

## Pre-Implementation

- [ ] 08-10, 08-16 and 08-17 landed; read spec.md, plan.md, 08-04's « What each entry may write » and « What the database does not check »
- [ ] Add 08-18 to the epic's index (split from 08-09)
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step.

- [ ] 1. `correction-rule.spec.ts`, then the rule (pure)
- [ ] 2. Migration, the walk, 08-04's table; AC 10; timestamp and function taken again just before the merge
- [ ] 3. The orphan, `FOLLOW`'s refusal, the night's list; AC 1 to 4
- [ ] 4. The corrections and their undo; AC 5 to 9
- [ ] 5. Routes, the shop's page; AC 11, 12; `heavy pnpm run generate:api`
- [ ] 6. Web: every text of « Screens »; AC 13
- [ ] 7. The mutations of the Test Plan, noted in Result
- [ ] 8. Docs: `runbook.md`, one line per correction; `deployment.md`

## Validation

- [ ] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`

## Human to-do

## Result

### Rollback Notes
