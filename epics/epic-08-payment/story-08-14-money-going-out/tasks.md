# Tasks — Story 08-14

## Status: planned

## Pre-Implementation

- [ ] Read spec.md, plan.md, `docs/plans/payment-mmgate.md` §4.1 and §7, and all of `apps/api/src/payments`
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step: see them fail for the right reason, then the code. Targeted runs only.

- [ ] 1. **The database.** `test/migrations/disbursements.e2e-spec.ts` (frame of `migrations/payments.e2e-spec.ts`): AC 19, 20. Then the SQL of plan.md, the rollback file, `schema.prisma`, `prisma generate` through `heavy`. Timestamp later than every merged migration
- [ ] 2. **Collections kept apart.** `test/disbursements-collections.e2e-spec.ts`: AC 18. Then the four edits of plan.md, « Collections ». Run `payments`, `payments-orange`, `payments-duplicate`, `mark-paid`: green, no assertion touched
- [ ] 3. **The answers.** `normalise.spec.ts` (new rows, and the four of `## Test Exemption`), then `normalise.ts`; `operation-step.ts` gets the new kind only
- [ ] 4. **The rules.** `disbursement-rule.spec.ts`: every row of the spec's two tables, every row of plan.md « Pieces by hand », a sweep of all totals 1 to 3 000 with capacities 500, 501, 750 and 999. Then `disbursement-rule.ts`
- [ ] 5. **The switch.** `money-out.config.spec.ts`: AC 17. Then the config, `env.ts`, `.env.example`, `vitest.config.e2e.ts`, `docs/deployment.md`
- [ ] 6. **The simulated provider.** `providers.spec.ts`: one test per digit of plan.md. Then `simulated.provider.ts` (`disburse` only)
- [ ] 7. **Asking.** `test/disbursements.e2e-spec.ts`, AC 2, 3, 5 (retry). Then `disbursement-hooks.ts`, `disbursements.service.ts`
- [ ] 8. **Sending, reading, ending.** Same file: AC 1, 4 to 11, 14 to 16, 21, 22. Then `disbursement-book.ts`, `disbursement-job.service.ts`, cron key 18, the module
- [ ] 9. **Crashes and races.** `test/disbursements-crash.e2e-spec.ts`: AC 12, 13
- [ ] 10. **Mutations** of the Test Plan, one at a time, noted in Result
- [ ] 11. **Guards and docs.** `payments-writes.spec.ts`; journal codes and labels; legal register; `docs/ops/runbook.md` (job 18, « L'argent ne sort plus »); `docs/ops/alerts.md`; `node scripts/launch-checklist.mjs`

## Validation

- [ ] `generate:api` leaves no diff (no route)
- [ ] `pnpm run lint:deps` green with `.dependency-cruiser.cjs` untouched
- [ ] Commands green via `heavy` (one verify at close). No browser

## Human to-do

- [ ] (before: deploy) Leave `MONEY_OUT` unset in production until 08-06, 08-07 and 08-09 are live and the real-money test plan (study §8, lines 6 to 9) has passed. Then set `MONEY_OUT=on`, only on your word.
- [ ] (before: deploy) Create the Sentry rule « L'argent qui sort » of `docs/ops/alerts.md` (each event, not only new issues) and check that its email arrives.
- [ ] (before: deploy) Ask MMGate: is a 301 without an IDOPER always « nothing sent »? Do 302 to 306 speak of us or of the person paid? Can a 500 or 501 to a payout have sent the money? Until it answers, we never send again in these cases.
- [ ] (before: deploy) Set `MONEY_OUT_DAILY_MAX_XAF` with the ceiling of the « binah-api » user: the same amount or less.

## Result

### Rollback Notes

## Test Exemption

| File | Test | Change and reason |
|---|---|---|
| `apps/api/src/payments/provider/normalise.spec.ts` | « payout: identification 302 », « 304 », « 306 » | `bad_number` becomes `identification`: the study does not say whose identification, so a good number must not be marked wrong |
| `apps/api/src/payments/provider/normalise.spec.ts` | « payout: partner 500 » | `auth` becomes `unknown`: the money may have left; « final » would send it twice (left by 08-01) |
