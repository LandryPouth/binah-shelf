# Tasks — Story 08-06

## Status: planned

## Pre-Implementation

- [ ] 08-04, 08-05 and 08-14 landed; read spec.md, plan.md, 08-14's « Doors », 08-04's « Numbers » and lock orders, the comment of `payoutNumberReady`
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step.

- [ ] 1. `payout-rule.spec.ts`, then the rule: amount, room share, states of the shop's view, next 10:00 (pure)
- [ ] 2. `test/migrations/payouts.e2e-spec.ts` (criterion 17), then the schema, both migrations, both rollbacks
- [ ] 3. `payableNumberNow` beside `payoutNumberReady`, on one query; 08-05's tests pass unchanged
- [ ] 4. `roomXaf`, tested with both kinds
- [ ] 5. `expectLedger` gets its payout term; criteria 1, 3, 4, 6, 15; then the hook, registered in `PaymentsModule.onModuleInit`
- [ ] 6. Criteria 2, 5, 7 to 13, 16, 20; then the batch (cron key 19, `PAYOUT_BATCH_ENABLED`)
- [ ] 7. Criterion 14: the races
- [ ] 8. The two messages and the three journal codes (API, shared, `messages/*.json`)
- [ ] 9. Criterion 18, then the route; `heavy pnpm run generate:api`
- [ ] 10. Web: « Prochain versement », every text of « Screens »
- [ ] 11. The mutations of the Test Plan, noted in Result
- [ ] 12. Docs: `.env.example`, `docs/deployment.md`, runbook (held payout, refused number), legal register; `business-rules.md` A9 names 08-06; 09-06 marked absorbed

One e2e file at a time through `binah-heavy`.

## Validation

- [ ] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`: every line of « Screens »
- [ ] If 08-07 merged first: the table « Two stories at once » of plan.md

## Human to-do

- [ ] (before: deploy) Answer: must a shop's first payout number also wait 72 h? It changes 08-05 only.
- [ ] (before: deploy) MMGate ceiling of « binah-api » raised to the expected daily payouts; balance topped up.
- [ ] (before: deploy) Create the WhatsApp templates `payout_sent` and `payout_number_refused` in Meta, in French and English, and set their two variables.
- [ ] (before: deploy) 08-19 and 08-17 merged before `MONEY_OUT=on`: without the first nobody can restart a stopped gate from a screen, without the second an unknown payout stops its shop's payouts for ever. 08-07 and 08-20 too. The whole list is in ORDER.md.
- [ ] (before: later) Say what happens to the money of a shop that stays suspended for good (proposed: you pay it by hand, and 08-18 records it).

## Result

### Rollback Notes
