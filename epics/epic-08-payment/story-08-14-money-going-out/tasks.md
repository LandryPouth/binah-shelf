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
- [ ] (before: deploy) Create the Sentry rule « L'argent qui sort » of `docs/ops/alerts.md` (each event, not only new issues) and check that its email arrives, and that a second alert of the same payout sends a second one (check the rule's action interval).
- [ ] (before: deploy) Choose the Sentry plan of production and set a spend or rate limit: a flood of errors must not use up the quota the money alerts need. The free plan's monthly quota is to be checked on Sentry's own site.
- [ ] (before: deploy) Ask MMGate: is a 301 without an IDOPER always « nothing sent »? Do 302 to 306 speak of us or of the person paid? Can a 500 or 501 to a payout have sent the money? Until it answers, we never send again in these cases.
- [ ] (before: deploy) Set `MONEY_OUT_DAILY_MAX_XAF` with the ceiling of the « binah-api » user: the same amount or less (never above 1 000 000).
- [ ] (before: deploy) Confirm or change what the build assumed for the money going out: a 302 to 306 holds the payout and stops every send; a payout is held at its 6th refusal in 24 h; more than 10 pieces waits; numbers are masked 30 days after the end.
- [ ] (before: deploy) During the real-money tests, read how MMGate writes `MONT` and `BENO` in its answer to a payout: an amount with fees or a masked number would stop every send (`MISMATCH`).
- [ ] (before: deploy) Before `MONEY_OUT=on`: read `docs/ops/backups.md`, « Restaurer à la main ». After any database restore (a backup, or Neon's point in time), `MONEY_OUT` stays off until every payout sent since has been compared with MMGate (steps 3 and 7): the restored database would send them again.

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
- `Disbursement.alertedAt` (migration 20261231220000 amended, not yet merged: a database migrated with its earlier text must be recreated; the rollback drops the whole table).
- The migration and collection e2e follow 08-03's order columns and reader's fee.

### Review round 2, fixed (31/12)

- A mismatch is its own column (`Disbursement.mismatch`, written on every row of the origin), kept through every later status write: never paid, no other piece nor retry, until the owner answers (08-09). Two database guards say it too.
- `restart` takes the stop it was shown (`stopId`, new at every cause) and refuses the system; a serious cause replaces a benign one, and every cause is journaled.
- Twin window 10 min; a number masked is never « already »; `IDOPER: 0` on a payout is unknown; a report is marked told once flushed (2 s at most).
- A mandatory money stop and comparison with MMGate in the restore procedure.
- Migration 20261231220000 amended again (columns `mismatch`, `stopId`): a database migrated with an earlier text must be recreated.

### Review round 3, fixed (31/12)

- The alerts reach Sentry: its Dedupe integration off (API-wide), its buffer at 1 000, a fingerprint and the `disbursementId` on each money report. Found while fixing: the buffer of 64 dropped the rest of a run's reports while `flush` answered true.
- While `flush` answers false, the same report is captured again after 30 min only (flushed again at each run).
- A piece above the day's limit by itself holds its row (`ABOVE_DAILY_LIMIT`), the gate open. A stop caused by a row names it, in the alert and the journal line (`MoneyOutGate.stopDisbursementId`).
- Doors for 08-09 (the real amount, a waiting retry), runbook (`CEILING`, `BALANCE`, `DAILY_LIMIT`, `ABOVE_DAILY_LIMIT`), restore steps for Neon's point in time, tests for the three rules that had none.
- Migration renamed to 20261231220000 (after `20261231210000_pricing_setting`, merged from develop) and amended again (column `stopDisbursementId`): a database migrated with an earlier text must be recreated.

Broken on purpose, each a red test: `Dedupe` back (3 of the real-SDK file); no fingerprint; the tag scrubbed; captured at every run; reports of this run not remembered; the hold removed; the `DAILY_LIMIT` or the answer's stop unnamed; a report, a hook failure or a failed step without the row; the gate marked without its `stopId`; a row marked without its status; `keepMismatch` skipping `HELD`.

Left open from round 3:

- With Dedupe off, an error that repeats is sent each time: a job step or a hook that fails at every run sends one event every 15 s or 5 min until fixed (quota).
- Not proven: that the Sentry rule emails a second alert of the same issue (its action interval), and the real service at all: the tests use the real SDK with a transport that sends nothing.
- A row held `ABOVE_DAILY_LIMIT` is held on its amount before any 311: MMGate might have taken it in pieces.

### Review round 4, fixed (01/01/2027)

- One limiter in the Sentry reporter: the same failure on the same row once in 15 min, logged when held; the money alerts all leave (list in plan.md « Decisions »). `takeNext` ends the run when the row could not be set aside. Found while fixing: `remind` forgot what was on its way before marking it (a database refusing writes had money alerts captured at every run), and the `step` tag was redacted by the scrubber until allowed.
- After a doubt, money left never leaves by itself: `HELD` / `NOT_SENT`, « Relancer » or « Annuler ». A late matching answer included: the disbursement stays `UNKNOWN` while a piece that would not pay the rest is followed.
- `MISMATCH` replaces `UNKNOWN_ANSWER` on the gate; `MONEY_OUT_DAILY_MAX_XAF=0` refused; the step in a failed job's fingerprint; Sentry plan in `## Human to-do`; the untested rules tested.
- Broken on purpose, each a red test: the limiter off; nothing exempt; `takeNext` going on; cleared before the marks; `MISMATCH` unseen; `>=` on the limit; never cleared; the gate key without the time, without the code; no bound on the way, on the sent; no step in the fingerprint; 0 accepted; the row or our own frame out of the limiter's key; a late followed one back to `IN_PROGRESS`; the rest sent after a doubt.
- The 15-minute limit also applies to reports that are not about money (`http`, `notification`, `cron`): the « Pic d'erreurs » and WhatsApp thresholds of `docs/ops/alerts.md` count different failures (said there).
- Left open by this round and closed by round 5: a disbursement whose end had not run never said `UNKNOWN`, so its remainder was not held. It lasted as long as the end failed (a hook or a write), not only within the run.

Tested on 01/01/2027 on private databases (`binah_s0814f4_a_*`), on the code as committed:

- e2e, one run of 26 files, 345 passed: the story's five, every `payments*` with its migrations, `mark-paid`, checkout and order files with their migrations, `error-reporting`, `health`, `journal`.
- Unit: `payments`, `common`, `admin`, legal register: 52 files, 1068 passed. `typecheck`, `lint` (0 errors), `lint:deps`: green. Launch checklist `--check`: green.
- `origin/develop` unchanged (ea08bf1e): nothing to merge.
- Not run: the full verify and suite, a browser, the real Sentry.

### Review round 5, fixed (01/01/2027)

- « After a doubt, nothing leaves by itself » no longer depends on the disbursement having said « unknown »: a paid piece queues the next one only when a status read said it, and a late answer to an operation given up as unknown makes its disbursement unknown at once.
- The other place that reads the doubt from the row: a `CANCELLED` written by 08-09, and the rows `keepMismatch` moves to `IN_PROGRESS`; both are rules for 08-09 in plan.md « Doors », since only it can write them. While an end fails, the row is also not reminded as `UNKNOWN` (`DISBURSEMENT_HOOK_FAILED` says it); left as it is.
- An `http` failure is named by its route pattern in the limiter; WhatsApp and « Pic d'erreurs » thresholds follow the limiter; a report told in a run is remembered before its mark; one runbook line for a row that can be neither sent nor set aside.
- Broken on purpose, each a red test: a late answer no longer makes the row unknown (3); it does so even when it says nothing more (1). Each other new rule seen red before its code.

### Tested

On 31/12, after the round 3 fixes and the merge of origin/develop (ea08bf1e, commit 606f9971), on private databases (`binah_s0814f3_*_test`):

- e2e, one run of 43 files, 498 passed, none skipped: the story's six, every `payments*`, `mark-paid`, checkout, cart, order, parcel, dispute, stock-hold, fee and pricing file with their migrations, `journal`, `error-reporting`, `health`. The real-SDK file again with `CI=true`: 6 passed.
- Unit, with `CI=true`: `common`, `payments`, `admin`, legal register: 51 files, 1059 passed. `typecheck`, `lint` (0 errors), `lint:deps` on the whole workspace; launch checklist `--check` and the launch-checklist and backup script tests (20): green.
- `prisma generate` then `generate:api` after the merge: no change in `openapi.json` or `schema.ts`. The restore SQL of `backups.md` run once as written, rolled back: `UPDATE 1`.
- Not run: the full verify and suite, a browser, the real Sentry.

After the round 2 fixes (code of commit 69260221), on a private database (`binah_s0814d_test`):

- Unit: `payments`, `common/reporting`, legal register: 17 files, 506 passed. `common/config` and `admin` not rerun (unchanged this round).
- e2e, one run of 10 files, 220 passed: `disbursements`, `-crash`, `-collections`, migration, `payments`, `payments-orange`, `payments-duplicate`, `mark-paid`, `error-reporting`, `health`.
- `typecheck`, `lint` (0 errors), `lint:deps`, `scripts/launch-checklist` and `backup` tests (57), launch checklist `--check`: green.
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
| round 2: a 400 settles despite the mismatch; `raw` overwritten | « an answer naming … », « no other piece after a restart … », crash « réussie on a mismatched piece » |
| round 2: the rule ignores the mismatch; the column not written; written on one row only; a waiting row not moved; the origin's rows not locked; a late one dropped; a retry allowed | crash « another amount or number answered … » (one or more each) |
| round 2: a second cause not journaled; a late answer replaces the IDOPER | crash « an IDOPER already taken too », « never takes the place of its IDOPER » |
| round 2: any stop restarted; the system restarts; a serious cause not shown, not re-told, or keeping the `stopId` | « restart lifts only the stop that was shown » |
| round 2: window 15 min; two digits compared; `IDOPER: 0` followed | rule spec, « over 10 min old », « last two digits », `normalise.spec.ts` |
| round 2: marked without the flush; flush always true | « still on its way » (2), `error-reporter.spec.ts` |
| round 2: each of the three database guards of `mismatch` | migration, « with a mismatch nobody answered … » |

### Left open

- Not run: the full verify and suite (closure), `migrations/payments*` e2e (they replay only the migrations before their own), `generate:api`.
- Not proven: how MMGate writes `MONT` and `BENO` on a payout (a fee included or a masked number would stop every send); the « unnamed 403 » shape; no real call was made.
- For the reviewer: `REQUIRES_REVIEW` does not stop the gate; a 600 explained by an older try of a collection is `UNKNOWN` (plan.md « Decisions »).
- Not confirmed by the owner: the other assumptions of plan.md « Decisions ».
- A report Sentry refuses or drops counts as told: its SDK's flush does not say (said again 24 h later).
- If the answer of a call cannot be written at all, its mismatch is lost with it: the operation is given up as `UNKNOWN`, sent nowhere, and the owner answers it from MMGate's records.
- A mismatch learnt after a disbursement was already paid cannot undo it: the stop and `DISBURSEMENT_MISMATCH` say it.
- Restore: nothing in code stops a restored database from sending; the runbook's steps do. No way yet to write by hand that a restored payout already left (08-09).

### Rollback Notes

1. `MONEY_OUT=off`, then wait until no `DISBURSE` operation is `SENDING`, `ACCEPTED` or `PENDING`: the old code does not follow them.
2. Revert the code. The tables may stay: the old code writes collections on the new schema.
3. Tables: `apps/api/prisma/rollbacks/20261231220000_disbursements.down.sql`. It refuses while one `Disbursement` row exists; after the first payout, correct forward.
4. Just before the merge, check the migration's timestamp is later than every merged one.

## Test Exemption

| File | Test | Change and reason |
|---|---|---|
| `apps/api/src/payments/provider/normalise.spec.ts` | « payout: identification 302 », « 304 », « 306 » | `bad_number` becomes `identification`: the study does not say whose identification, so a good number must not be marked wrong |
| `apps/api/src/payments/provider/normalise.spec.ts` | « payout: partner 500 » | `auth` becomes `unknown`: the money may have left; « final » would send it twice (left by 08-01) |
| `apps/api/test/disbursements.e2e-spec.ts` | « an answer naming %s: followed, reported, everything stopped, nothing sent again » | the disbursement ends `UNKNOWN`, no longer `SUCCEEDED`: the old assertion held the defect (review round 2, P1-1); assertions on the operation, the column and the hook added |
| `apps/api/test/disbursements.e2e-spec.ts` | « a request of ours over 15 min old » | now « over 10 min old », the request aged 10 min instead of 16: the window is MMGate's own (P3-1); it refuses to send again more often than before |
| `apps/api/test/disbursements.e2e-spec.ts` | « criterion 21 … » | asking again once the number is masked throws `ORIGIN_ALREADY_QUEUED` instead of answering `already`: two digits could be another number's (P3-2) |
| `apps/api/test/disbursements.e2e-spec.ts`, `disbursements-crash.e2e-spec.ts` | every call to `restart` | the door now takes the stop that was shown (P2-2): they go through `world.restart`, which reads it first; their assertions are unchanged |
| `apps/api/src/payments/payments-writes.spec.ts` | « only payments writes PaymentIntent and ProviderOperation » | renamed « … Disbursement and MoneyOutGate » and widened to the story's two tables: it refuses more than before |
| `apps/api/test/disbursements.e2e-spec.ts` | « nothing is marked told while the report is still on its way … » and « one held in this run stays owed … » | the clock moves 31 min where it moved 1 min before the next capture: the old timing held a capture at every run, the defect (review round 3, P2-1). Every count asserted before is still asserted, and « still 1 after 1 min » is added |
| `apps/api/src/payments/disbursements/disbursement-rule.spec.ts` | « paid in full: succeeded; a piece paid with some left: queued now » | its last line: unknown with a paid piece and money left is `HELD` / `NOT_SENT`, no longer `QUEUED` (review round 4, P2-2): safer, a hand is needed after any doubt |
| `apps/api/test/disbursements.e2e-spec.ts` | « the owner’s answer alone moves it on … » | the same (P2-2): after the owner's answer it is `HELD`, then `resume` sends the rest; its outcomes are `held`, `held`, `paid`. Every other assertion kept, and the amounts sent are now asserted |
| `apps/api/src/payments/disbursements/money-out.config.spec.ts` | « 1 000 000 F a day unless another whole number » | `0` is no longer a limit (P3-6, refused, in its own test); `1` is asserted in its place |
| `apps/api/src/payments/disbursements/disbursement-rule.spec.ts` | « a piece paid with nothing left to ask: waits 30 minutes, then the whole » | its paid piece was built with `kind: null`; it now has `succeeded`, what a status read writes (review round 5, P2-1). The assertion is unchanged, and `null` is asserted held in a new test |
| `apps/api/test/error-reporting.e2e-spec.ts` | « reports unexpected errors only … » | the context compared now holds `route`, the pattern (review round 5, P3-2): one more field asserted |
| `apps/api/test/disbursements-alerts.e2e-spec.ts` | « story 08-01’s alerts too … » | the three ids are compared sorted: the SDK does not promise their order (P3-2). The reporter is now built per test with its own clock |
