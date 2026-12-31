# Tasks — Story 08-14

## Status: in-progress

## Pre-Implementation

- [x] Read spec.md, plan.md, `docs/plans/payment-mmgate.md` §4.1 and §7, and all of `apps/api/src/payments`
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step: see them fail for the right reason, then the code. Targeted runs only.

- [x] 1. **The database.** `test/migrations/disbursements.e2e-spec.ts` (frame of `migrations/payments.e2e-spec.ts`): AC 19, 20. Then the SQL of plan.md, the rollback file, `schema.prisma`, `prisma generate` through `heavy`. Timestamp later than every merged migration
- [x] 2. **Collections kept apart.** `test/disbursements-collections.e2e-spec.ts`: AC 18. Then the four edits of plan.md, « Collections ». Run `payments`, `payments-orange`, `payments-duplicate`, `mark-paid`: green, no assertion touched
- [x] 3. **The answers.** `normalise.spec.ts` (new rows, and the four of `## Test Exemption`), then `normalise.ts`; `operation-step.ts` gets the new kind only
- [x] 4. **The rules.** `disbursement-rule.spec.ts`: every row of the spec's two tables, every row of plan.md « Pieces by hand », a sweep of all totals 1 to 3 000 with capacities 500, 501, 750 and 999. Then `disbursement-rule.ts`
- [x] 5. **The switch.** `money-out.config.spec.ts`: AC 17. Then the config, `env.ts`, `.env.example`, `vitest.config.e2e.ts`, `docs/deployment.md`
- [x] 6. **The simulated provider.** `providers.spec.ts`: one test per digit of plan.md. Then `simulated.provider.ts` (`disburse` only)
- [x] 7. **Asking.** `test/disbursements.e2e-spec.ts`, AC 2, 3, 5 (retry). Then `disbursement-hooks.ts`, `disbursements.service.ts`
- [x] 8. **Sending, reading, ending.** Same file: AC 1, 4 to 11, 14 to 16, 21, 22. Then `disbursement-book.ts`, `disbursement-job.service.ts`, cron key 18, the module
- [x] 9. **Crashes and races.** `test/disbursements-crash.e2e-spec.ts`: AC 12, 13
- [x] 10. **Mutations** of the Test Plan, one at a time, noted in Result
- [x] 11. **Guards and docs.** `payments-writes.spec.ts`; journal codes and labels; legal register; `docs/ops/runbook.md` (job 18, « L'argent ne sort plus »); `docs/ops/alerts.md`; `node scripts/launch-checklist.mjs`

## Validation

- [ ] `generate:api` leaves no diff (no route). Not run here: no controller or DTO is changed
- [x] `pnpm run lint:deps` green with `.dependency-cruiser.cjs` untouched
- [ ] Commands green via `heavy` (one verify at close). No browser

## Human to-do

- [ ] (before: deploy) Leave `MONEY_OUT` unset in production until 08-06, 08-07 and 08-09 are live and the real-money test plan (study §8, lines 6 to 9) has passed. Then set `MONEY_OUT=on`, only on your word.
- [ ] (before: deploy) Create the Sentry rule « L'argent qui sort » of `docs/ops/alerts.md` (each event, not only new issues) and check that its email arrives.
- [ ] (before: deploy) Ask MMGate: is a 301 without an IDOPER always « nothing sent »? Do 302 to 306 speak of us or of the person paid? Can a 500 or 501 to a payout have sent the money? Until it answers, we never send again in these cases.
- [ ] (before: deploy) Set `MONEY_OUT_DAILY_MAX_XAF` with the ceiling of the « binah-api » user: the same amount or less (never above 1 000 000).
- [ ] (before: deploy) Confirm or change what the build assumed for the money going out: a 302 to 306 holds the payout and stops every send; a payout is held at its 6th refusal in 24 h; more than 10 pieces waits; numbers are masked 30 days after the end.
- [ ] (before: deploy) During the real-money tests, read how MMGate writes `MONT` and `BENO` in its answer to a payout: an amount with fees or a masked number would stop every send (`MISMATCH`).

## Result

Built on 31/12/2026, simulated provider only. Commits: `git log 6d821479..` on `story-08-14-money-going-out`.

### Done

- Tables `Disbursement` and `MoneyOutGate`, payout operations, CHECKs, triggers, rollback file.
- `Disbursements` (`queue`, `resume`, `cancel`, `restart`, `gate`), `DisbursementHooks`, the job every 15 s (lock 18), `MONEY_OUT`, the day's limit, the global stop, the reports.
- The payment job reads collections only. `payment-settlement.service.ts` and `.dependency-cruiser.cjs` are not touched.
- Journal codes, write guards (`disburse` is called by the job's file only), legal register, runbook, alert rule, launch checklist.

### Review round 1, fixed (31/12)

- A 600 is explained by a request under 15 min old; a 403 naming no operation is unknown for a payout; a payout answer naming another amount or number stops everything (`MISMATCH`); an IDOPER that cannot be read is unknown.
- Nothing leaves while an operation is `SENDING`; past 24 h a status without any answer is asked 12 more times; `MONEY_OUT_DAILY_MAX_XAF` above 1 000 000 refuses the start.
- `Disbursement.alertedAt` (migration 20261231190000 amended, not yet merged: a database migrated with its earlier text must be recreated; the rollback drops the whole table).
- The migration and collection e2e follow 08-03's order columns and reader's fee.

### Tested

- Unit: `payments`, `common/config`, `admin`, legal register: 390 passed; with `CI=true`, the config specs too. Web `audit-actions`: 8 passed before the fixes, not rerun (no journal code added).
- e2e on a fresh private database (`binah_s0814b_test`), one run of 9 files, 194 passed: `disbursements` 45, `-crash` 30, `-collections` 4, migration 3, then `payments`, `payments-orange`, `payments-duplicate`, `mark-paid`, `journal` (112), their files unchanged.
- `pnpm run typecheck`, `pnpm run lint`, `lint:deps` (`.dependency-cruiser.cjs` untouched), `check-messages`, launch checklist `--check`: green.
- Schema against the migrated database: only the partial and raw-SQL index lines Prisma always shows; no table, column or type differs.

### Broken on purpose (each turned a test red)

| Broken | Red test |
|---|---|
| unique index dropped | migration, « criteria 3 and 19 » |
| trigger 1 dropped | migration, « criteria 3 and 19 » and « criterion 20 » |
| `UNKNOWN` read as `QUEUED` | rule spec « unknown as soon as one is »; « criterion 7 » (5) |
| T2 and T3 merged | « criterion 14 » |
| gate not stopped on a 305 | rule spec « 305 »; « criterion 8: a 305 » |
| `maySend` not called | « criterion 15 » (both) |
| kind filter removed: payment claim, payment stale sweep, payout claim, payout stale sweep | « criterion 18 » (one each) |
| switch ignored | « criterion 17 » |
| `asked` left empty | rule spec (6); « criterion 4 » |
| no `SENDING` check before a call | crash, « an answer that cannot be written stops the sends » |
| gate read without its row lock | crash, « the 24 h limit holds when runs cross » and « four runs at once » |

### Left open

- Not run: the full verify and suite (closure), `migrations/payments*` e2e (they replay only the migrations before their own), `generate:api`.
- Not proven: how MMGate writes `MONT` and `BENO` on a payout (a fee included or a masked number would stop every send); the « unnamed 403 » shape; no real call was made.
- For the reviewer: `REQUIRES_REVIEW` does not stop the gate; a 600 explained by an older try of a collection is `UNKNOWN` (plan.md « Decisions »).
- Not confirmed by the owner: the other assumptions of plan.md « Decisions ».

### Rollback Notes

1. `MONEY_OUT=off`, then wait until no `DISBURSE` operation is `SENDING`, `ACCEPTED` or `PENDING`: the old code does not follow them.
2. Revert the code. The tables may stay: the old code writes collections on the new schema.
3. Tables: `apps/api/prisma/rollbacks/20261231190000_disbursements.down.sql`. It refuses while one `Disbursement` row exists; after the first payout, correct forward.
4. Just before the merge, check the migration's timestamp is later than every merged one.

## Test Exemption

| File | Test | Change and reason |
|---|---|---|
| `apps/api/src/payments/provider/normalise.spec.ts` | « payout: identification 302 », « 304 », « 306 » | `bad_number` becomes `identification`: the study does not say whose identification, so a good number must not be marked wrong |
| `apps/api/src/payments/provider/normalise.spec.ts` | « payout: partner 500 » | `auth` becomes `unknown`: the money may have left; « final » would send it twice (left by 08-01) |
| `apps/api/src/payments/payments-writes.spec.ts` | « only payments writes PaymentIntent and ProviderOperation » | renamed « … Disbursement and MoneyOutGate » and widened to the story's two tables: it refuses more than before |
