# Tasks — Story 08-17

## Status: planned

## Pre-Implementation

- [ ] 08-04, 08-14 and 08-07 landed; read spec.md, plan.md, 08-14's « Doors », state table and review round 5, 08-04's « What each entry may write »
- [ ] Add 08-17 to the epic's index (split from 08-09)
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step.

- [ ] 1. Migration, the walk, the accounts, 08-04's table; AC 17; timestamp set again just before the merge, the function copied again from the last migration that wrote it
- [ ] 2. `review-rule.spec.ts`, then the rule (pure)
- [ ] 3. `concludeIn`, `lockOrigin`: every test of 08-14 green, unchanged
- [ ] 4. Answers on payouts: AC 1 to 5, 7, 9, 15, 16
- [ ] 5. The waiting retry, two sendings in doubt and « found paid »: AC 6, 8, 21; then the step of the `REFUNDS` job
- [ ] 6. Answers on payments: AC 10 to 13
- [ ] 7. Races: AC 14
- [ ] 8. The list, the routes, the journal: AC 18, 19; `heavy pnpm run generate:api`
- [ ] 9. Web: « À traiter », the page, each answer, every text; the link from « Argent », or the tab if this story is the first; AC 20
- [ ] 10. The mutations of the Test Plan, noted in Result
- [ ] 11. Docs: `runbook.md` (how to read MMGate's dashboard; one line per refusal), `alerts.md`

## Validation

- [ ] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`

## Human to-do

- [ ] (before: deploy) On MMGate's dashboard, check what one line shows: operation number, whole phone number, amount, state. The form asks for them.
- [ ] (before: deploy) Merged before `MONEY_OUT=on`: without it an unknown sending can never be ended.

## Result

### Rollback Notes
