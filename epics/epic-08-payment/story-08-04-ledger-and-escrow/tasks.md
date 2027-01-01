# Tasks — Story 08-04

## Status: in-progress

## Pre-Implementation

- [x] 08-03 landed; read spec.md, plan.md, the epic's « Escrow », 08-03's « Numbers »
- [x] Copy « Lines to change in `index.md` » into the index; create the folders of 08-13 to 08-15 (08-13 only: 08-14 has its folder on its own branch, 08-15 is its index line)
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step: see them fail for the right reason, then the code.

- [x] 1. **The database.** `test/migrations/ledger.e2e-spec.ts` (frame of `migrations/payments.e2e-spec.ts`): AC 6, 7, 9, 13. Then the SQL, the rollback file, `schema.prisma`, `prisma generate` (through `heavy`). The timestamp is later than every merged migration
- [x] 2. **The ledger.** `ledger-lines.spec.ts`, then the module: helpers, `post`, `balanceOf`, `totals`. `ledger-writes.spec.ts`. AC 8 in `test/ledger.e2e-spec.ts`, two calls at once included
- [x] 3. **Boundaries.** The two rules, the widened `payments-boundaries`; `pnpm run lint:deps`, and see it refuse an import from `orders`
- [x] 4. **The booking.** `expectLedger` and `forgetLedger`, then AC 1 to 5, 10, 11; then `escrow-facts.ts`, `collection-booking.ts` and the call in `PaymentSettlement`
- [x] 5. **Existing payment files** (`payments`, `payments-orange`, `payments-duplicate`, `service-fees`): clean-up through `forgetLedger`, `expectLedger` at the end. No assertion touched
- [x] 6. **Mutations** of the Test Plan, noted in Result
- [x] 7. **Docs**: legal register (three tables), `docs/architecture.md` (module `ledger`), `docs/deployment.md` (the check before the migration)

Targeted runs: `cd apps/api && pnpm exec vitest run src/ledger src/payments src/legal-register.spec.ts`; one e2e file at a time through `binah-heavy`.

## Validation

- [x] `generate:api` leaves no diff (no route changed)
- [ ] Commands green via `heavy` (one verify at close)

## Human to-do

- [ ] (before: deploy) Before this migration: payment closed, no collection already succeeded, and, when the migration of 08-03 is already applied, no order whose fees are not its rates (two queries in `docs/deployment.md`, « Paiement (epic 08) »).
- [ ] (before: deploy) After this deploy, once the old API is stopped: run the query of the successful collections with no ledger entry; it returns nothing (`docs/deployment.md`, « Paiement (epic 08) »).
- [ ] (before: deploy) The privacy page says we keep the record of money received, held and paid, without a name or a number: one change with 08-01's to-do on the legal texts.

## Result

Every payment received is booked in the settlement's own transaction: held (`ESCROW_HELD`, one `OrderEscrow` row) when the order becomes paid, set aside (`SUSPENSE`) otherwise. The database keeps both tables unchangeable and balanced at commit; the `ledger` module is the only way in.

Run on 31/12/2026, targeted only (no full suite, no `verify`):

- e2e, 13 files in one run (ledger, ledger migration, payments, payments-orange, payments-duplicate, service-fees, and seven files that place or read orders): 220 passed, 3 failed, all three wrong tests of `ledger.e2e-spec.ts` (an earlier order read to success by the next one's read; a spy keeping calls; a Prisma error message). After the fix, the two ledger files: 39 of 39.
- unit, `src/ledger src/payments src/orders src/legal-register.spec.ts`: 345 of 345.
- `typecheck`, `lint` (warnings older than this story), `CI=true lint:deps` (1932 modules, no violation; a probe import of `ledger/public` from `orders` was refused).

Mutations seen red:

- booking call removed: 18 tests of `ledger.e2e-spec.ts` (AC 1 to 5, 10, 12);
- unique origin: AC 8; each of the four append-only and truncate triggers: AC 6; the balance trigger on transactions: AC 7 (balance, line count); on lines: three AC 7 tests;
- order row lock: AC 7 (two sessions); the accounts' CHECK: AC 7 (missing order or shop); the fee CHECK: its own test;
- the rollback's refusal, whole, or for the escrow alone: AC 13.

Left open: no full `verify`; `generate:api` not run (no route or DTO changed); the schema was not compared with a migrated database (`prisma migrate diff`), the DDL comes from the schema-to-schema diff; no review, no evidence.

Review round 1 fixed (31/12/2026, plan.md « Review findings »), then `develop` merged (15-11, 15-13, 15-15; no conflict; the ledger's timestamp still sorts last):
- e2e on the merged tree, 28 files (ledger and its migration, payments, checkout, orders, handover, cart, disputes): 368 of 368; unit `src/ledger src/payments src/orders src/legal-register.spec.ts`: 347 of 347.
- `typecheck`, `lint` (`api:check` included: contract up to date), `CI=true lint:deps` (1943 modules), launch checklist `--check`.
- Seen red without its rule: the composite keys, one shop per entry, the payout guard and its row lock, the amount asked, the order's lock and the shop's lock for the settlement first; the source guard with a probe migration.
- `prisma migrate diff` against a migrated database: nothing on this story's tables.
- The migration was changed in place: a private database that applied its first text (`binah_s0804_test`, `_g2`) keeps it until rolled back with the file of commit `4e09963a` or recreated.
- Still left open: no full `verify`, no evidence.

Review round 2 fixed (31/12/2026, plan.md « Review findings »; all 8 findings):
- The database now also refuses: money moved to another shop through a line without a shop, two orders in one entry, a `PAYOUT_QUEUED` above what the shop has (the shop's row locked, two at once included; a refund may still leave a debt), any write under REPEATABLE READ; a temporary table no longer hides the ledger from its checks.
- Accepted as before, one test each: partial refund sent in two disbursements then the rest released, whole refund with a debt, money set aside refunded or held again, payout partly confirmed and returned (one transaction or two), returned money queued again.
- On the final tree: e2e, 10 files (ledger and its migration, payments, payments-orange, payments-duplicate, service-fees, checkout, the two handover files, mark-paid): 223 of 223; unit `src/ledger src/payments src/legal-register.spec.ts`: 261 of 261; API `typecheck`, `lint` (`api:check` up to date), `CI=true lint:deps` (1943 modules), launch checklist `--check`; `prisma migrate diff` against a migrated database: only indexes of other stories' tables, nothing of the ledger.
- Seen red without its rule: the order's shop, one order, the payout guard, its row lock, its limit to `PAYOUT_QUEUED`, the three origin kinds, `pg_temp`, the REPEATABLE READ refusal, and each new pattern of the source test.
- The migration was changed in place again: `binah_s0804_test`, `binah_s0804c_test`, `binah_s0804r_test` and `binah_s0804r2_test` (with their `_g2`) hold older texts; `binah_s0804d_test` holds this one.
- Still left open: no full suite, no `verify`, no evidence; the cost of the payout sum was not measured again.

Review round 3 fixed (31/12/2026, plan.md « Review findings »; all 8 findings), then `develop` merged twice (#180; #181, 08-12) and the migration renamed `20261231230000_ledger`:
- The ledger is written under READ COMMITTED only. A `PAYOUT_IN_FLIGHT` line belongs to the three payout kinds, and each of them keeps to its accounts. The side of a payout's line was left unchecked (closed below).
- On the final code: e2e, 39 files (ledger and its migration, payments, pricing settings, checkout, orders, handover, cart, disputes, shop suspension and their migrations): 440 of 440; unit `src/ledger src/payments src/pricing src/legal-register.spec.ts`: 315 of 315; API `typecheck`, `lint`, `api:check`, `CI=true lint:deps` (1962 modules), launch checklist `--check`; `generate:api` leaves no diff.
- Seen red without its rule: the isolation level, each of the three account clauses (`PAYOUT_RETURNED` alone too), the origin in the in-flight sum, and AC 9 with money left in flight.
- Private databases `binah_s0804f3_test`, `_g2`, `_red_test` hold the ledger under its old name: recreate, do not migrate. `binah_s0804f3_m_test` and `_m_g2` hold this one.
- Still left open: no full suite, no `verify`, no evidence.

The closed list (31/12/2026, plan.md « Decisions »; spec.md « What each entry may write »):
- The partial rules on a payout's accounts are replaced by one closed list, kind × account × side: 27 of the 162 cases are accepted, any other is refused, a kind or an account added later included. Two rules beside it: an order is released once (the release's origin is the order), and never refunded more than was received for it (the order's row locked).
- `develop` had not moved. On the final code: e2e, 29 files (ledger and its migration, payments, service fees, checkout, orders, handover, disputes and their migrations): 340 of 340; unit `src/ledger src/payments src/legal-register.spec.ts`: 261 of 261; `typecheck`, `lint`, `CI=true lint:deps` (1962 modules), launch checklist `--check`.
- Seen red, one change of the SQL at a time (26, the text of `87fbec57` included: 10 tests red): the whole list, each kind's line, the two reverses, the refusal of an unknown value, the release's origin, the refund bound and its lock, and again each older guard whose test changed shape.
- The migration was changed in place: `binah_s0804f3_m_test` and `_m_g2` hold the text before; `binah_s0804a_fin_test` and `binah_s0804a_fin_g2_test` hold this one.
- Still left open: no full suite, no `verify`, no evidence. What the database does not check is listed in spec.md, each case with the story that must prove it.

Review round 4 fixed (01/01/2027, plan.md « Review findings »; all 3 findings), tests, notes and one schema comment only:
- The walk over every kind, account and side and the guard tests now run on a database with every migration; old orders and the rollback stay at this story's version. All 14 acceptance criteria ticked in spec.md.
- Tried with a temporary later migration, then removed: a new kind and a new account added as spec.md now says, 40 of 40 and 19 of 19; a function that loses the refund bound and the payout guard, 4 of 40 red.
- The orders' web test keeps its clock in the orders' year (cherry-picked from `fix/orders-test-clock`: it failed once 2027 began).
- `develop` had not moved (ea08bf1e). Targeted: both ledger e2e files 67 of 67, unit `src/ledger src/payments` 258 of 258, `orders.test.tsx` 22 of 22; `typecheck`, `lint`, `CI=true lint:deps` (1962 modules), launch checklist `--check`; `generate:api` leaves no diff.
- Private databases `binah_s0804c_close_test`, `_close_g2_test`, `binah_s0804c_expkind_test`, `_expcareless_test`, `_expaccount_test`: the three « exp » ones hold a temporary migration, recreate before any use.

### Rollback Notes

See plan.md, « Rollback ». The rollback file also drops `Order_fees_match_rates`. The private e2e databases of this story applied the first text of the append-only trigger function (same refusals, another SQLSTATE); the migration test runs the final SQL on a scratch database.
