# Tasks — Story 08-07

## Status: in-progress

## Pre-Implementation

- [ ] 08-04, 08-13 and 08-14 landed; read spec.md, plan.md, 08-14's « Doors », 08-04's « Numbers » and lock orders, 08-13's `escrowParts`, 08-06's table « Two stories at once »
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step.

- [ ] 1. `refund-rule.spec.ts` with R1 to R9, then the rule: amount, cause, may it leave (pure)
- [ ] 2. `test/migrations/refunds.e2e-spec.ts` (criterion 14), then the schema, both migrations, both rollbacks
- [ ] 3. `outcomesOf` in `disputes/public`; `outcomeOf` unchanged
- [ ] 4. `expectLedger` gets its refund term; criteria 1, 2, 3, 6, 7, 11; then the transaction and the job (cron key 20)
- [ ] 5. Criteria 4, 5, 12, 13; then the hook, registered in `PaymentsModule.onModuleInit`, and the alert
- [ ] 6. Criterion 8, then the three waiting reasons and `REFUND_TO_ORANGE`
- [ ] 7. Criteria 9, 10: the races
- [ ] 8. Criterion 16, then `closedWhere`
- [ ] 9. The message, the three journal codes (API, shared, `messages/*.json`)
- [ ] 10. Criteria 15, 18, then the two routes; `heavy pnpm run generate:api`
- [ ] 11. Web: every text of « Screens »; the four old texts removed
- [ ] 12. The mutations of the Test Plan, noted in Result
- [ ] 13. Docs: `.env.example`, `docs/deployment.md`, runbook (a refund waiting or failed), `alerts.md`, legal register

One e2e file at a time through `binah-heavy`.

## Validation

- [ ] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`: every line of « Screens »
- [ ] If 08-06 merged first: its table « Two stories at once »

## Human to-do

- [ ] (before: deploy) MMGate question 15: can another SIM pay an Orange code? If no, set `REFUND_TO_ORANGE=on`. Until then each Orange refund waits for you.
- [ ] (before: deploy) Create the WhatsApp template `refund_sent` in Meta, in French and English, and set its variable.
- [ ] (before: deploy) 08-20 and 08-17 merged before `MONEY_OUT=on`: without the first a failed refund can only be looked at, without the second an unknown one never ends.

## Result

### Rollback Notes
