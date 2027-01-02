# Tasks — Story 08-19

## Status: done

## Pre-Implementation

- [x] 08-06 and 08-14 landed; read spec.md, plan.md, 08-14's « Doors » and its list of stop codes
- [x] Add 08-19 to the epic's index (split from 08-06)
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step.

- [x] 1. Criteria 3 to 8, 12 at the service, then « Relancer », « Annuler », « Le numéro est bon »
- [x] 2. Criteria 1, 2, 9, 10, then the six routes, error codes, `roles-coverage`; `heavy pnpm run generate:api`
- [x] 3. Three journal codes (API, shared, `messages/*.json`)
- [x] 4. Web: band, list, dialogs, « À traiter »: every text of « Screens »
- [x] 5. The mutations of the Test Plan, noted in Result
- [x] 6. Runbook: « money is stopped », « a payout is held »

One e2e file at a time through `binah-heavy`.

## Validation

- [x] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `cdt`

## Test Exemption

Tests changed with the behaviour they describe (review 1), none weakened:

| File | Test | Change and reason |
|---|---|---|
| `apps/web/__tests__/admin-money-payouts.test.tsx` | « cancels after saying the money leaves again tomorrow », now « cancels after saying the money can leave again within minutes » | the sentence it locked (« demain matin ») was false: a payout of an earlier day leaves at the next pass, ten minutes later |
| same | « restarts the stop on screen… » | « partiront aussitôt » was false beyond the 24 h room |
| same | « FAILED CANCELLED: the state and the reason… » | « Annulé par vous » was false for another admin and for a part already paid |
| same | « FAILED REFUSED: the state and the reason… » | « repart au prochain envoi » was false for a suspended shop or a blocked number |
| same | « confirms a refused number » | « au prochain envoi de 10 h » was false: a pass runs every 10 min until 11:50 |
| same | « every cause and reason the API writes… » | the exact list of causes gains `RESTORE`, checked against backups.md |
| `apps/api/test/payouts-desk.e2e-spec.ts` | « what needs a decision… » | its held payout is a suspended shop's: « Relancer » is no longer offered there (it always answered 409) |
| `apps/api/test/payouts.e2e-spec.ts` | « criterion 20: …the only payout route is a read », now « …a seller has one read, the desk decides on payouts that exist » | this story's four desk routes join the expected list; the POSTs that must answer 404 are unchanged |
| `apps/web/__tests__/admin-money-payouts.test.tsx` (review 2) | « says why it stopped » (`DAILY_LIMIT`, `UNKNOWN_ANSWER`, `MISMATCH`, the counted line), « restarts the stop on screen… » | the band counts payouts and refunds and says so; no sentence sends to a list of this page; `MISMATCH` has its own sentence |
| same | « HELD ORIGIN_REFUSED », « HELD NOT_SENT », « FAILED REFUSED », « a refused payout promises no next one… » | the old sentences were not always true (a part already paid, a reason that is neither) |
| same | « every cause and reason the API writes… » | the exact list of causes gains `MISMATCH` |
| `apps/api/test/payouts-desk.e2e-spec.ts` (review 2) | « the page says whether money leaves… », « what needs a decision… » | the exact answers gain `laterStop`, and `overDailyMax`, `noRoom`, `roomAt` |
| same (review 3) | « a held payout above the daily limit », « … no room until a time », « says a refusal: PAYOUT_ABOVE_DAILY_LIMIT » | the sentences were false (« arrêterait toutes les sorties ») or incomplete (a time that holds only if nothing else leaves, no way out named) |
| `apps/api/test/payouts-desk.e2e-spec.ts` (review 3) | « after a restore, a later serious stop… » | its restore SQL moved to a helper shared with the new test; same statement |

## Human to-do

- [ ] (before: deploy) Once, in the simulated mode, stop and restart the money yourself from the page.

## Result

Implemented on 01/01/2027, closed on 02/01/2027 (« Closure » below).

**Built.** Six `ADMIN` routes (`GET /v1/admin/money-out`, `POST …/restart`, `GET /v1/admin/payouts`, `POST …/{id}/resume|cancel|clear-number`) through 08-14's doors, each action one transaction with its reason journaled; three journal codes, six error codes; the page `/admin/money/payouts` (band, « À décider / Tous », rows, dialogs); two « À traiter » sentences; the journal's missing causes of the money going out (`CEILING`, `UNKNOWN_ANSWER` and four more); runbook. No migration.

**Tested.**

- e2e on a database of its own: `payouts-desk` (33 tests, written first and seen failing with 404), then `payouts`, `payments`, `privileged-routes` on the final code (4 files, 148 passed). Before the last additive change: also `payouts-races` and the four `disbursements` files (8 files, 256 passed).
- API unit: one full run showed 7 failures from this story's module move and error codes; fixed, those files and the coverage specs pass. The whole unit run was not repeated.
- Web: admin, message and repo-scanning files pass; the whole web suite was not run. The page's tests were written after its components; the « unreadable list » and journal-cause tests were seen failing first.
- Typecheck, lint, `lint:deps` and the repo checks pass.

**Mutations of the Test Plan, each caught, each file put back:** payout locked before the disbursement (2 tests fail); `payableNumberNow` not read (3); `stopId` taken fresh by the server (1); `OWN_SHOP` removed (1); `cancel` writing the ledger a second time (2).

**Browser (after the review 1 fixes).** Production build, simulated provider, a scratch database, `/fr` and `/en` at 390 and 1440 px: the list with held, refused, waiting, unknown, paid and cancelled rows, the four dialogs (drawers at 390), the `RESTORE` band and the band without the gate's line: no horizontal overflow, no console error on the pages read. With `MONEY_OUT=off`, at 390 px: the restart toast (`/en`) and the « Relancer » toast (`/fr`) say nothing leaves. Not opened: « À traiter », the refusal toasts.

**Left open then.** 08-09's `/admin/money` should link `/admin/money/payouts` (done at the merge, below).

**Review 1 fixes (01/01/2027).** « Annuler » and « Le numéro est bon » name no day and no hour; `RESTORE` has its own sentence; no restart button when the gate's line is missing; the restart toast and dialog stay true with `MONEY_OUT` off and beyond the 24 h room; « Relancer » is not offered where it could only be refused (`notPayable`), by the sender's own rule, and `resume` refuses the same cases as before; a queued payout that cannot leave reads « Attend de partir » (`waiting`), and « Relancer » then says it waits; a refused row promises no next payout and says when the shop cannot be paid. After the fixes: `payouts-desk` and `privileged-routes` (2 files, 46 passed); before the last two of them, `payouts-desk` and `payouts` (2 files, 98 passed); the page's and the audit journal's web tests (56), the message and text files (315), typecheck and lint of `api`, `web` and `openapi-client`, and the message, token, native-element and project-name checks pass. The tests of these fixes were written with the code, not seen failing first.

**Review 2 fixes (02/01/2027).** After a restore, a later cause is named under `RESTORE`, which stays (`laterStop`); « Relancer » is neither offered nor accepted while what is left is above the 24 h limit or does not fit in it now (`PAYOUT_ABOVE_DAILY_LIMIT`, `PAYOUT_NO_ROOM`), and the row says why, with the time when one frees it; `MISMATCH` has its sentence; the band says it counts refunds too; the sentences of a refused, unpayable or unsent payout are true with a part paid. `origin/develop` (08-07) merged: one registry of hooks and one set of doors (`DisbursementDoorsModule`), counted by an e2e.

**Review 3 fixes (02/01/2027).** Above the 24 h limit, the refusal and the row say the payout cannot leave again and that « Annuler » gets it paid in several payouts; the « no room » time says it holds only if nothing else leaves; no « relancez » without the button; after a restore over a stop, its cause is still named (`laterStop` reads since the last restart). The restore test was seen failing with `laterStop: null`, the web sentences failing before their texts.

**Merge of 08-09** (02/01/2027). « Argent » (`/admin/money`) links « Versements aux boutiques » (test seen failing first). The comparison has its own module and needs no door; `PaymentsModule` declares neither `Disbursements` nor `DisbursementHooks`; `money-out.config.spec.ts` is this story's. No migration and no cron key of `develop` changed. After it: e2e `payouts-desk`, `payouts`, `payouts-races`, `refunds`, `reconciliation`, `money-view` on a database of its own (6 files, 220 tests); unit `payments`, `ledger`, `audit`, `common` and the role coverage (62 files, 1 271 tests); web desk, messages and journal (25 files, 675 tests); typecheck, lint, `lint:deps`. Browser (`cdt`, simulated provider, a database of its own, held payouts and a restore stop written by SQL): `/admin/money` and `/admin/money/payouts` at 390 and 1440 px, fr and en, no horizontal overflow. Not opened there: the dialogs and the toasts.

**Closure** (02/01/2027). `ai-flow verify` green on `6c8e7197`, on a fresh `binah_s0819cv_test` (typecheck, the whole test suite, lint, `lint:deps`; the tests took 35 min). Review round 3 passed with six P3 (plan.md). 18-01 (`b698f705`) was merged after that verify, with no conflict and no change under `payments`, `ledger` or `admin`, and no migration of this story to re-order: no second full verify, CI proves that merge. Checked after it: offline install, Prisma client, OpenAPI and client generated again with no difference, typecheck, lint, `lint:deps`, unit `payments`, `reputation`, `common` and role coverage, the web files of the desk, messages, reliability, legal and account, and `scripts/*.test.mjs`.

**Left for later.** A resumed payout can pass an older waiting refund (08-20: one rule for the batch and for « Relancer »). The `IDENTIFICATION` and `INVALID_REQUEST` sentences still end « avant de relancer » when « Relancer » is not offered. Not opened in a browser since the review 1 fixes: the dialogs and the toasts.

### Rollback Notes

Revert the code: no table, no migration. Queued payouts go on, held ones wait, `numberClearedAt` already written stays true. Journal lines `PAYOUT_RETRIED`, `PAYOUT_CANCELLED` and `PAYOUT_NUMBER_CLEARED` would then show as raw codes.
