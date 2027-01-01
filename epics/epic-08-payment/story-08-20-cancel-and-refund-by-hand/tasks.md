# Tasks — Story 08-20

## Status: planned

## Pre-Implementation

- [ ] 08-07 and 08-13 landed; read spec.md, plan.md, 08-07's transaction, 08-04's « What each entry may write » and how to add a kind, `stock-holds.service.ts`
- [ ] Add 08-20 to the epic's index (split from 08-07)
- [ ] List every use of `CANCELLED` in the API and the web, and say what each does with a paid one
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step.

- [ ] 1. Transitions and timeline (unit), then `cancelPaidIn`
- [ ] 2. The four migrations and their rollbacks, criterion 13
- [ ] 3. Criterion 2, then `returnHolderSaleIn`
- [ ] 4. Criteria 1, 3, 4, 8, 15, then the shop's cancel
- [ ] 5. Criteria 5, 6, 7, 9, then the owner's notice and refund, the dispute's cancel, the catch-up
- [ ] 6. Criteria 10, 11, 12, then the four actions of the refunds page; `expectLedger` knows `REFUND_CLOSED`
- [ ] 7. Criterion 14: the races
- [ ] 8. Messages, journal, error codes; criterion 16, then the routes; `heavy pnpm run generate:api`
- [ ] 9. Web: every text of « Screens »; « À traiter »
- [ ] 10. The mutations of the Test Plan, noted in Result
- [ ] 11. Docs: 08-04's list, runbook, legal register

One e2e file at a time through `binah-heavy`.

## Validation

- [ ] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`

## Human to-do

- [ ] (before: deploy) Create the WhatsApp templates `order_cancelled_paid`, `refund_notice` and `order_refunded_shop` in Meta, in French and English, and set their variables.
- [ ] (before: deploy) Agree that « Remboursé autrement » turns the money kept at MMGate into ours, since you paid the reader yourself.

## Result

### Rollback Notes
