# Tasks — Story 08-09

## Status: done

## Pre-Implementation

- [x] 08-04, 08-13 and 08-14 landed; read spec.md, plan.md, 08-04's « Numbers », 08-14's « Doors »
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step.

- [x] 1. `reconciliation-rule.spec.ts` (R1 to R10), then the rule (pure)
- [x] 2. Migration and its test; set its timestamp again just before the merge
- [x] 3. `ledger-reads.ts`, then `reconciliation-facts.ts`: the snapshot and the four lists; AC 7 to 9
- [x] 4. The run, its retries, the job (lock 21, 02:00, hourly until 08:00); AC 1 to 6, 10
- [x] 5. Who is told: email, report, journal, « À traiter »; AC 2, 5, 15
- [x] 6. `owner-share.ts`, the two reads and « Comparer maintenant »; AC 11 to 13; `heavy pnpm run generate:api`
- [x] 7. Web: the tab, the page, every text of « Screens »; AC 14
- [x] 8. The mutations of the Test Plan, noted in Result
- [x] 9. Docs: `deployment.md`, `.env.example`, `runbook.md` (what to do for each verdict), `alerts.md`

One e2e file at a time through `binah-heavy`.

## Validation

- [x] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`

## Human to-do

- [ ] (before: deploy) Ask MMGate when `SOLDE` moves for a payout and for a collection (at the insertion or at the confirmation), and whether its fee leaves `SOLDE` at once.
- [ ] (before: deploy) In the real-money test, note `SOLDE` before and after each operation, and set `RECONCILIATION_FEE_MAX_BPS` to the dearest fee seen, rounded up.
- [ ] (before: deploy) Create the Sentry rule « MMGate et le grand livre »: `binah-api`, tag `source:payment`, `errorCode` starting with `RECONCILIATION_`, `environment:production`, every event (`docs/ops/alerts.md`).

## Result

**Built.** The comparison of each night (`payments/reconciliation/`, cron lock 21, 02:00 then hourly to 08:00 in Douala), its table `ReconciliationRun` (migration `20270101115000`, with its rollback), who is told (email fr/en, Sentry, journal, « À traiter »), `GET /v1/admin/money`, `GET /v1/admin/money/shops`, `POST /v1/admin/money/compare`, the « Argent » page and its tab, and the docs. It moves no money and changes no ledger function.

**Tested** (01/01/2027, after review round 1 and the merge of 08-16; never MMGate, never the dev database).
- Unit: API `payments`, `ledger`, `admin`, `common/mail`, 31 files, 548 tests.
- e2e, on a fresh `binah_s0809f2_test`: `reconciliation`, `money-view`, the `reconciliation-run` migration and 08-16's `owner-entries` and migration, 5 files, 89 tests.
- Web: the desk's tab tests, `admin-money`, `admin-owner-entries`, `audit-actions`.
- Typecheck of `api` and `web`, `pnpm run lint`, `pnpm run lint:deps`.
- After review round 3: e2e `reconciliation` and `money-view` on a fresh `binah_s0809f3_test`, 2 files, 60 tests; web `admin-money` (38) and the messages tests (43); typecheck of `api` and `web`, oxlint of the files touched. P3-1 seen failing first; without `FEES`, without `IN_FLIGHT`, or with any comparison by hand counted, its test fails.

**At the merge of 08-06 and 08-07** (02/01/2027, simulated provider, own databases `binah_s0809close_*`).
- Both sides kept in every conflict; OpenAPI and client generated again. Typecheck, lint, boundaries, launch checklist; unit: API `payments`, `ledger`, `admin`, `common` 64 files, 1 276 tests; web desk, messages and journal 25 files, 366 tests.
- e2e: `reconciliation`, `money-view`, the migration, `refunds`, `payouts`, 157 of 159. The two others (`payouts`: a large shop is paid within days; `refunds`: the refund that has waited longest goes first) passed 20 s on the shared, loaded machine, also alone; with 120 s on the command line both pass. CI ran them in 4 to 7 s before this merge.
- New: a refund sent by 08-07 is counted as a payout is by the comparison; « arrivés trop tard » counts what 08-07 refunds as late (seen failing first: 2 for 5).
- Browser (`cdt`, runs written by SQL, ledger from two paid orders and entries written by hand): « Argent » at 390 and 1440 px, fr and en, with a gap and its holes, by shop and totals; at 390 px every other verdict, each failure, a stale night, a comparison by hand and no run; « Comparer maintenant » twice (the second says to wait a minute). No horizontal overflow.

**First closure** (02/01/2027). `ai-flow verify` green on `584812cd`; the two day's-limit tests named above passed in it, and alone under the normal 20 s (15.1 s and 15.7 s) once the machine was quieter. The independent review passed `8af36dc3`. Review round 4 then reopened the story (the merge and the late-payment count). The local verify may now take 45 minutes (`validation.timeoutMs`, owner, 02/01/2027).

AC 14, as checked: the board's eyebrow, serif title and ruled rows, with no lead paragraph of its own; components from `packages/ui` (`check-native-elements`); the link « Frais et retraits » shows even when nothing is recorded, being the way to record the first one.

**After review round 4** (02/01/2027, own database `binah_s0809f4_test`). « Argent » and « À traiter » say the same fee figure, never the money under way; a gap names the money under way it may hold, on the page and in the email, whose ledger figure is now the page's; a gap a later comparison by hand no longer saw is not said again.
- e2e `reconciliation` and `money-view`, 2 files, 67 tests; unit: API `payments`, `ledger`, `common/mail`, 31 files, 591 tests; web `admin-money`, the messages, journal, nav and owner entries, 6 files, 131 tests.
- Typecheck of `api` and `web`, oxlint of the files touched, `lint:deps`, the `check-*` scripts.
- Browser (`cdt`, own database `binah_s0809f4_browser`, runs written by SQL): « Argent » at 390 and 1440 px, fr and en, for a `FEES` night with a sending under way, a gap each way, and a kept gap. No horizontal overflow. The emails not seen in a mail client.
- After the merge of `develop` (13-07): typecheck, `lint:deps`, the `check-*` scripts, and e2e `reconciliation`, `money-view` and `cron-lock` again.

**After review round 5** (02/01/2027, own database `binah_s0809c_test`). Round 5 passed on round 4's fixes with one P3: beside a silent night, the last answer now stands even when it was made by hand after the night and a later comparison by hand got none.
- Seen failing first: 3 tests of `money-view.e2e-spec.ts`. Then e2e `money-view` and `reconciliation`, 2 files, 69 tests; web `admin-money`, 47 tests; typecheck of `api` and `web`, oxlint of the files touched, `api-check`. That fix was not reviewed apart, and no screen was looked at again (it changes none).

**Closure** (02/01/2027). `ai-flow verify` green on `6c88de1e`, on a fresh `binah_s0809cv_test`, in about 30 minutes: typecheck; the whole test suite (web 150 files, 2 573 tests); lint; `lint:deps`.

**Broken on purpose, each seen by a test:** Fo left out, Fi on the negative side, each bound made strict, `FEES` without limit, told without the last difference (rule spec); P left out, list 2 reading the operation only, the second snapshot skipped (e2e).

**Not checked.** The sentences of « À traiter » in a browser (hidden with the simulated provider; held by `admin-money.test.tsx`). `ai-flow harness preflight --story`. Never MMGate.

**Left open.**
- A day whose fee is not recorded yet keeps 3 % of its successes in M: a loss under it reads `FEES` until the fee is written.
- The 1 F of rounding for each live fee grows with the number of fees recorded.
- An email that never leaves (no admin with a confirmed address, Resend down) makes each night try again and report again to Sentry.
- A list of holes keeps 100 ids: one replaced by another beyond them is not seen as a change.
- An error of the balance read that is not « unreachable » fails the try and is reported by the cron; at 08:00 no « no answer » email leaves for it.
- The migration's time was set to `20270101115000` at the merge of 08-06 and 08-07 (their last is `20270101110100`).
- A loss below the margin, or a sending under way for more than 48 h, can still read « sans doute ses frais ».
- A `DRIFT` night stays in « À traiter » until the next night, even when a later comparison by hand adds up.

### Rollback Notes

Revert the pull request. The table stays and nobody reads it; `prisma/rollbacks/20270101115000_reconciliation_run.down.sql` drops it (revert the code first). No money depends on it, and no existing table changes.
