# Tasks — Story 08-19

## Status: in-progress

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

- [ ] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`

## Human to-do

- [ ] (before: deploy) Once, in the simulated mode, stop and restart the money yourself from the page.

## Result

Implemented on 01/01/2027, not closed: no `ai-flow verify`, no review, no push.

**Built.** Six `ADMIN` routes (`GET /v1/admin/money-out`, `POST …/restart`, `GET /v1/admin/payouts`, `POST …/{id}/resume|cancel|clear-number`) through 08-14's doors, each action one transaction with its reason journaled; three journal codes, six error codes; the page `/admin/money/payouts` (band, « À décider / Tous », rows, dialogs); two « À traiter » sentences; the journal's missing causes of the money going out (`CEILING`, `UNKNOWN_ANSWER` and four more); runbook. No migration.

**Tested.**

- e2e on a database of its own: `payouts-desk` (33 tests, written first and seen failing with 404), then `payouts`, `payments`, `privileged-routes` on the final code (4 files, 148 passed). Before the last additive change: also `payouts-races` and the four `disbursements` files (8 files, 256 passed).
- API unit: one full run showed 7 failures from this story's module move and error codes; fixed, those files and the coverage specs pass. The whole unit run was not repeated.
- Web: admin, message and repo-scanning files pass; the whole web suite was not run. The page's tests were written after its components; the « unreadable list » and journal-cause tests were seen failing first.
- Typecheck, lint, `lint:deps` and the repo checks pass.

**Mutations of the Test Plan, each caught, each file put back:** payout locked before the disbursement (2 tests fail); `payableNumberNow` not read (3); `stopId` taken fresh by the server (1); `OWN_SHOP` removed (1); `cancel` writing the ledger a second time (2).

**Left open.** The browser look at 390 and 1440 px, `/fr` and `/en` (horizontal overflow included): not done, the machine's slots were held by another story's verify. 08-09's `/admin/money` should link `/admin/money/payouts`.

### Rollback Notes

Revert the code: no table, no migration. Queued payouts go on, held ones wait, `numberClearedAt` already written stays true. Journal lines `PAYOUT_RETRIED`, `PAYOUT_CANCELLED` and `PAYOUT_NUMBER_CLEARED` would then show as raw codes.
