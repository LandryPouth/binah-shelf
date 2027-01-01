# Tasks — Story 08-09

## Status: planned

## Pre-Implementation

- [ ] 08-04, 08-13 and 08-14 landed; read spec.md, plan.md, 08-04's « Numbers », 08-14's « Doors »
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step.

- [ ] 1. `reconciliation-rule.spec.ts` (R1 to R10), then the rule (pure)
- [ ] 2. Migration and its test; set its timestamp again just before the merge
- [ ] 3. `ledger-reads.ts`, then `reconciliation-facts.ts`: the snapshot and the four lists; AC 7 to 9
- [ ] 4. The run, its retries, the job (lock 21, 02:00, hourly until 08:00); AC 1 to 6, 10
- [ ] 5. Who is told: email, report, journal, « À traiter »; AC 2, 5, 15
- [ ] 6. `owner-share.ts`, the two reads and « Comparer maintenant »; AC 11 to 13; `heavy pnpm run generate:api`
- [ ] 7. Web: the tab, the page, every text of « Screens »; AC 14
- [ ] 8. The mutations of the Test Plan, noted in Result
- [ ] 9. Docs: `deployment.md`, `.env.example`, `runbook.md` (what to do for each verdict), `alerts.md`

One e2e file at a time through `binah-heavy`.

## Validation

- [ ] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`

## Human to-do

- [ ] (before: deploy) Ask MMGate when `SOLDE` moves for a payout and for a collection (at the insertion or at the confirmation), and whether its fee leaves `SOLDE` at once.
- [ ] (before: deploy) In the real-money test, note `SOLDE` before and after each operation, and set `RECONCILIATION_FEE_MAX_BPS` to the dearest fee seen, rounded up.

## Result

### Rollback Notes
