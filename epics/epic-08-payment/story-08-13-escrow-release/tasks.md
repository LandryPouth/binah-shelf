# Tasks — Story 08-13

## Status: in-progress

## Pre-Implementation

- [x] 08-04 landed; read spec.md, plan.md, 08-04's « Numbers » and « Design », 09-04's window
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step.

- [x] 1. `escrow-parts.spec.ts` and `escrow-rule.spec.ts`, then both files (pure)
- [x] 2. `openOn` in `disputes/public`, the facts in `orders/escrow-facts.ts`; `expectLedger` gets its release term
- [x] 3. `test/escrow.e2e-spec.ts`, AC 1 to 7, 9, 10, 12; then the job (`ESCROW_RELEASE_HOURS`, `ESCROW_RELEASE_ENABLED`, cron key 17), the journal kind (API and shared)
- [ ] 4. AC 8; then `adminContacts`, the alert, the email in both languages, the admin's route
- [ ] 5. AC 11; then the two escrow routes; `heavy pnpm run generate:api`
- [ ] 6. Web: the reader's line, the shop's line, the desk's sentence and list; every text of « Screens »
- [ ] 7. The mutations of the Test Plan, noted in Result
- [ ] 8. Docs: `docs/deployment.md` and `.env.example` (two variables); `docs/product/business-rules.md` A8 names 08-04 and 08-13

One e2e file at a time through `binah-heavy`.

## Validation

- [ ] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`: every line of « Screens »

## Human to-do

## Result

### Rollback Notes
