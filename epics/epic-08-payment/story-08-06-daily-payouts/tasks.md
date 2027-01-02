# Tasks — Story 08-06

## Status: done

## Pre-Implementation

- [x] 08-04, 08-05 and 08-14 landed; read spec.md, plan.md, 08-14's « Doors », 08-04's « Numbers » and lock orders, the comment of `payoutNumberReady`
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step.

- [x] 1. `payout-rule.spec.ts`, then the rule: amount, room share, states of the shop's view, next 10:00 (pure)
- [x] 2. `test/migrations/payouts.e2e-spec.ts` (criterion 17), then the schema, both migrations, both rollbacks
- [x] 3. `payableNumberNow` beside `payoutNumberReady`, on one query; 08-05's tests pass unchanged
- [x] 4. `roomXaf`, tested with both kinds
- [x] 5. `expectLedger` gets its payout term; criteria 1, 3, 4, 6, 15; then the hook, registered in `PaymentsModule.onModuleInit`
- [x] 6. Criteria 2, 5, 7 to 13, 16, 20; then the batch (cron key 19, `PAYOUT_BATCH_ENABLED`)
- [x] 7. Criterion 14: the races
- [x] 8. The two messages and the three journal codes (API, shared, `messages/*.json`)
- [x] 9. Criterion 18, then the route; `heavy pnpm run generate:api`
- [x] 10. Web: « Prochain versement », every text of « Screens »
- [x] 11. The mutations of the Test Plan, noted in Result
- [x] 12. Docs: `.env.example`, `docs/deployment.md`, runbook (held payout, refused number), legal register; `business-rules.md` A9 names 08-06; 09-06 marked absorbed

One e2e file at a time through `binah-heavy`.

## Validation

- [x] Commands green: one `ai-flow verify` at close, on the final tree (Result, « Close »); browser 390/1440 fr/en: see « Close » for what was seen when
- [x] 08-07 not merged here, nothing to do. If 08-07 merged first: the table « Two stories at once » of plan.md

## Human to-do

- [ ] (before: deploy) Answer: must a shop's first payout number also wait 72 h? It changes 08-05 only.
- [ ] (before: deploy) MMGate ceiling of « binah-api » raised to the expected daily payouts; balance topped up.
- [ ] (before: deploy) Create the WhatsApp templates `payout_sent` and `payout_number_refused` in Meta, in French and English, and set their two variables. Where the other eleven are already set, the API refuses to start until these two are set too, and 08-07's `refund_sent` (fourteen or none).
- [ ] (before: deploy) 08-19 and 08-17 merged before `MONEY_OUT=on`: without the first nobody can restart a stopped gate from a screen, without the second an unknown payout stops its shop's payouts for ever. 08-07 and 08-20 too.
- [ ] (before: later) Say what happens to the money of a shop that stays suspended for good (proposed: you pay it by hand, and 08-18 records it).
- [ ] (before: later) Drop the story’s throwaway databases (`binah_s0806_test*`, `binah_s0806_browser`, `binah_s0806f1_test`, `binah_s0806f2_test`, `binah_s0806f3_test`, `binah_s0806r4_test`, `binah_s0806r4_g2_test`, `binah_s0806close_test`).

## Result

Built on 01/01/2027, simulated provider only, `MONEY_OUT` off by default. Commits: `git log 12d0bd7f..` on `story-08-06-daily-payouts`. Closed the same day (« Close » below).

### Done

- Tables and enum `Payout`, two migrations (`20270101100000`, `20270101100100`), two rollbacks, the database's own guards.
- The 10:00 batch (cron key 19, `PAYOUT_BATCH_ENABLED`), the `SHOP` hook (`maySend`, `settled`), `roomXaf`, `payableNumberNow`, the two WhatsApp messages, three journal codes, `GET /v1/seller/payouts/next`.
- « Mon argent » : the « Prochain versement » section, French and English.
- Docs: `.env.example`, `deployment.md`, runbook, register of processing, rule A9. 09-06 was already marked absorbed.

### Tests run (no full suite, no `ai-flow verify`)

- `payouts.e2e` 38, `payouts-races.e2e` 12, `migrations/payouts.e2e` 5.
- 08-04, 08-05, 08-14 and payment e2e (10 files, 343 tests): `ledger`, `payout-number`, `disbursements` (4 files), `payments` (3 files), `service-fees`.
- API unit tests (`vitest run src`): 1936, of which 2 failed on the register and the deployment doc before those docs were written; both files pass since. Payments, ledger, common, admin, notifications and register again after the last edit: 62 files, 1189 tests.
- Web: 12 files, 225 tests (`next-payout.test.tsx` among them).
- Typecheck and lint of `api` and `web`, typecheck of `shared`, `lint:deps`, message, token, native-element, project-name and pinned-action checks: green.
- `ai-flow harness preflight --story`: risk medium, recommends STANDARD; the story stays STRICT.

### Mutations of the Test Plan (throwaway copy): each failed a test

`payoutNumberReady` called second; balance read before the shop's lock; day's unique index dropped; `Payout_one_unfinished` dropped; `PAYOUT_RETURNED` for the whole amount; `maySend` always yes; ledger origin set to the payout's id; room without the other kind; room with the held ones; `unpaidXaf` for `paidXaf`; number compared by its digits only.

### Browser (outside verify)

Own database `binah_s0806_browser`, demo bookseller of Bastos, Playwright on the installed Chromium 1259: the 15 states of « Screens » in `/fr` and `/en` at 390 and 1440 px (60 views), each with its text, no horizontal overflow. The money was released, queued and sent through the services and the simulated provider by a scratch script, not by clicking through pay and hand-over. One console error, a 404 on the home page after sign-in, not on « Mon argent ».

### Review round 1 fixes

The 4 P2 and 5 P3 of plan.md « Round 1 » fixed, decisions under plan.md « Decisions ». Run: `payouts.e2e` 46, `payouts-races.e2e` 13, `disbursements` (4 files), `payout-rule.spec` 21, `next-payout.test.tsx` 46; typecheck of `api`, `web`, `openapi-client`; lint of `api` and `web`, `check-messages`, `api:check`, `check-project-name`, `lint:deps`. Each new test failed on the old code. The new `WAITING` and « past 10:00 » lines were not looked at in a browser. Database `binah_s0806f1_test` left to drop.

### Review round 2 fixes

develop merged (08-13 in). The P2 and the P3 of plan.md « Round 2 » fixed, one carried to 08-07; decisions under « Review round 2 ». New: state `NUMBER_PENDING`, field `sentXaf`, `balanceOf(…, until)`, Sentry `PAYOUT_BATCH_WAITING`; no migration. Run: `payouts.e2e`, `payouts-races.e2e`, `migrations/payouts.e2e`, `escrow.e2e`, `ledger.e2e` (130 tests); API unit tests of payments and ledger (510); web `next-payout`, messages (97); `backup.test.mjs` (37); typecheck and lint of `api` and `web`, `api-check`, `lint:deps`, message, token, native-element, project-name and pinned-action checks. With their fix removed, the five new or changed batch tests failed. `NUMBER_PENDING` and the « already sent » line were not looked at in a browser.

### Review round 3 fixes

The P2 and the three P3 of plan.md « Round 3 » fixed; the queue's rule and why it holds are under « Review round 3 » in Decisions, with two changes to the rule given. New: `payoutTurn` and `fullRoomAt` (pure), `Disbursements.usedXaf` (`roomXaf` reads it), the line « Les jours chargés… » under a planned amount; no migration. develop merged (08-16 in): `owner-entries.e2e` registered its own `SHOP` hook, which is now taken, so it replaces ours with spies; its assertions are unchanged. Run on `binah_s0806f3_test`: `payouts.e2e` 62, with `payouts-races`, `migrations/payouts`, `ledger`, `disbursements`, `owner-entries` and `migrations/owner-entry`: 218 tests. API unit tests of payments, ledger, admin, common 1235; web 174; typecheck, lint with the repository's checks, `lint:deps`. Six mutations each failed a test: without « half », without the part, without the hold, order by paid payouts only, shops never paid first, the alert at the last pass only. The days simulated are fast ones: twelve passes, sends asked a minute later, without the job. The new line was not looked at in a browser.

### Close (01/01/2027)

- Review: four rounds, the last by a fresh reviewer: PASS, no P0, P1 or P2; its four P3 are in plan.md « Round 4 ».
- `ai-flow verify` on the final tree (develop merged, landing sections in), fresh database `binah_s0806close_test`: typecheck, test, lint, `lint:deps` green; no scan finding. Counts read from the logs: web 2498, ui 159, shared 69, translation 173, e2e-bench unit 46, repository scripts 189. The API tests passed (exit 0); their counts are not kept by the log.
- Browser, criterion 19, « Mon argent » on `/seller/money`, `/fr` and `/en`, 390 and 1440 px: the last check (after the round 3 fixes) has `PLANNED` (before and after 10:00, tomorrow), `SENDING`, `WAITING`, `CHECKING`, `NUMBER_PENDING`, a last payout paid in part, and the journal. `BELOW_MIN`, `OWING` and `SUSPENDED` were not seen again in it, nor `NO_NUMBER`, `NUMBER_LATER`, `NUMBER_REFUSED` and `PAUSED`: those were seen in the first check only (« Browser » above). The shell merged from develop afterwards (tab bar, header) was not looked at with this page.
- Criterion 14, a release: by design it does not wait for the batch; its money leaves the next day.

### Rollback Notes

Plan.md « Rollback »: `PAYOUT_BATCH_ENABLED=false`, wait for no unfinished `SHOP` disbursement, revert the code; right before the reverted code starts, `prisma/rollbacks/20270101100100_payout_notifications.down.sql` (a notification row of the two new kinds would make the outbox sweep fail), then `20270101100000_payouts.down.sql` (refuses if a payout row exists). The enum labels stay.
