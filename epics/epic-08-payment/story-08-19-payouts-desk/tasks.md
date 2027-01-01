# Tasks — Story 08-19

## Status: in-progress

## Pre-Implementation

- [ ] 08-06 and 08-14 landed; read spec.md, plan.md, 08-14's « Doors » and its list of stop codes
- [ ] Add 08-19 to the epic's index (split from 08-06)
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step.

- [ ] 1. Criteria 3 to 8, 12 at the service, then « Relancer », « Annuler », « Le numéro est bon »
- [ ] 2. Criteria 1, 2, 9, 10, then the six routes, error codes, `roles-coverage`; `heavy pnpm run generate:api`
- [ ] 3. Three journal codes (API, shared, `messages/*.json`)
- [ ] 4. Web: band, list, dialogs, « À traiter »: every text of « Screens »
- [ ] 5. The mutations of the Test Plan, noted in Result
- [ ] 6. Runbook: « money is stopped », « a payout is held »

One e2e file at a time through `binah-heavy`.

## Validation

- [ ] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`

## Human to-do

- [ ] (before: deploy) Once, in the simulated mode, stop and restart the money yourself from the page.

## Result

### Rollback Notes
