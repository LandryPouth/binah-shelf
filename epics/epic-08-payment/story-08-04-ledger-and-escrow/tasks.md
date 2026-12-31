# Tasks — Story 08-04

## Status: planned

## Pre-Implementation

- [ ] 08-03 landed; read spec.md, plan.md, the epic's « Escrow », 08-03's « Numbers »
- [ ] Copy « Lines to change in `index.md` » into the index; create the folders of 08-13 to 08-15
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step: see them fail for the right reason, then the code.

- [ ] 1. **The database.** `test/migrations/ledger.e2e-spec.ts` (frame of `migrations/payments.e2e-spec.ts`): AC 6, 7, 9, 13. Then the SQL, the rollback file, `schema.prisma`, `prisma generate` (through `heavy`). The timestamp is later than every merged migration
- [ ] 2. **The ledger.** `ledger-lines.spec.ts`, then the module: helpers, `post`, `balanceOf`, `totals`. `ledger-writes.spec.ts`. AC 8 in `test/ledger.e2e-spec.ts`, two calls at once included
- [ ] 3. **Boundaries.** The two rules, the widened `payments-boundaries`; `pnpm run lint:deps`, and see it refuse an import from `orders`
- [ ] 4. **The booking.** `expectLedger` and `forgetLedger`, then AC 1 to 5, 10, 11; then `escrow-facts.ts`, `collection-booking.ts` and the call in `PaymentSettlement`
- [ ] 5. **Existing payment files** (`payments`, `payments-orange`, `payments-duplicate`, `service-fees`): clean-up through `forgetLedger`, `expectLedger` at the end. No assertion touched
- [ ] 6. **Mutations** of the Test Plan, noted in Result
- [ ] 7. **Docs**: legal register (three tables), `docs/architecture.md` (module `ledger`), `docs/deployment.md` (the check before the migration)

Targeted runs: `cd apps/api && pnpm exec vitest run src/ledger src/payments src/legal-register.spec.ts`; one e2e file at a time through `binah-heavy`.

## Validation

- [ ] `generate:api` leaves no diff (no route changed)
- [ ] Commands green via `heavy` (one verify at close)

## Human to-do

- [ ] (before: deploy) Before this migration: payment closed, and no collection already succeeded (query in `docs/deployment.md`).
- [ ] (before: deploy) The privacy page says we keep the record of money received, held and paid, without a name or a number: one change with 08-01's to-do on the legal texts.

## Result

### Rollback Notes
