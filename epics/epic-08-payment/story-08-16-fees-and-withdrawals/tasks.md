# Tasks — Story 08-16

## Status: planned

## Pre-Implementation

- [ ] 08-04 landed; read spec.md, plan.md, 08-04's « What the database does not check »
- [ ] Add 08-16 to the epic's index (split from 08-09)
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step.

- [ ] 1. `owner-entry-rule.spec.ts` (W0 to W5), then the rule and `owner-share.ts` (if `LOSSES` exists, it is taken off)
- [ ] 2. Migration and its test, AC 10; its timestamp set again just before the merge
- [ ] 3. `expectedProviderFeeXaf` in `orders/public`
- [ ] 4. The service: fee, withdrawal, undo; AC 1 to 9, 12
- [ ] 5. The routes, journal kinds, error codes; AC 11; `heavy pnpm run generate:api`
- [ ] 6. Web: the page, the form, every text; the link from « Argent », or the tab if this story is the first; AC 13
- [ ] 7. The mutations of the Test Plan, noted in Result
- [ ] 8. Docs: `runbook.md` (record the fees each Monday; record a withdrawal first), `business-rules.md` A5

## Validation

- [ ] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`

## Human to-do

- [ ] (before: deploy) Tell the owner: on MMGate's dashboard, a withdrawal is recorded here first.

## Result

### Rollback Notes
