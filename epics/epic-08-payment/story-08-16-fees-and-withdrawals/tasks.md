# Tasks — Story 08-16

## Status: in-progress

## Pre-Implementation

- [x] 08-04 landed; read spec.md, plan.md, 08-04's « What the database does not check »
- [x] Add 08-16 to the epic's index (split from 08-09)
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step.

- [x] 1. `owner-entry-rule.spec.ts` (W0 to W5), then the rule and `owner-share.ts` (if `LOSSES` exists, it is taken off)
- [x] 2. Migration and its test, AC 10; its timestamp set again just before the merge
- [x] 3. `expectedProviderFeeXaf` in `orders/public`
- [x] 4. The service: fee, withdrawal, undo; AC 1 to 9, 12
- [x] 5. The routes, journal kinds, error codes; AC 11; `heavy pnpm run generate:api`
- [x] 6. Web: the page, the form, every text; the link from « Argent », or the tab if this story is the first; AC 13
- [x] 7. The mutations of the Test Plan, noted in Result
- [x] 8. Docs: `runbook.md` (record the fees each Monday; record a withdrawal first), `business-rules.md` A5

## Validation

- [ ] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`

## Human to-do

- [ ] (before: deploy) Tell the owner: on MMGate's dashboard, a withdrawal is recorded here first.

## Test Exemption

Story 10-01 and 10-09's tests renamed with the behaviour they describe, none weakened (reported by the proof scan):

| File | Old title | Change and reason |
|---|---|---|
| `apps/web/__tests__/admin-ideas.test.tsx` | « lists À traiter, Boutiques, Catalogue (story 10-04), Idées with its unread count, Commandes (story 09-03), Litiges (story 09-05), Traduction, Réglages (story 08-12), Journal (story 10-02); « Idées » is current on /admin/ideas » | gains « Argent (story 08-16) » in the title and `/admin/money/entries` in the expected tabs: the tenth tab |
| `apps/web/__tests__/admin-nav.test.tsx` | « the bar's menu shows from 1101 px, one line a tab » | 1160 px: with the tenth tab the account's name was cut at 1101 px; same assertions at the new width |
| `apps/web/__tests__/admin-nav.test.tsx` | « below 1101 px the four links stay reachable, on a strip under the bar » | 1160 px, for the same reason; same assertions |

Review round 1, the story's own test: « fees are late past 7 days that are over and recorded nowhere » (`owner-entry-rule.spec.ts`) now gives `uncoveredSince` the periods and not the last day covered; the same cases, and one more. « AC 5: the days of two fees never overlap … » (`owner-entries.e2e-spec.ts`) asks for the days up to today from three days ago, no longer from `2026-05-01`: over 92 days, now refused before `PERIOD_NOT_OVER`; the same assertions.

## Result

### Done

- `OwnerEntry` (migration `20270101020000_owner_entry`, with its `.down.sql`), append-only in the database; one undo by a unique key.
- The rule (`payments/owner-share.ts`, `payments/owner-entries/`), the service under the `owner-money` lock, `expectedProviderFeeXaf`, `owedByShops`.
- Admin routes under `/v1/admin/money`, journal codes, error codes, OpenAPI.
- `/admin/money/entries` and the « Argent » tab (this story is the first of the money pages: the tab opens it; 08-09 moves it to `/admin/money`).
- `runbook.md`, `business-rules.md` A5, the data register.

### Broken on purpose (each put back)

| Rule broken | Test that turned red (`test/owner-entries.e2e-spec.ts` unless said) |
|---|---|
| The `owner-money` lock removed | AC 3 (two withdrawals), AC 6 (two tabs), AC 8 (two undos), AC 9 |
| Totals read before the lock | AC 3 (two withdrawals), AC 9 |
| The service's one-undo check removed | AC 8 (both) |
| The id made by the server | AC 6 (both) |
| The same id not looked up | AC 6 (both), AC 7 (same id) |
| The 24 h check removed | AC 7 (both) |
| Above « à vous » accepted | AC 2, AC 3 (both) |
| The cash bound removed | AC 4 (13 620 F), AC 9 |
| Shops’ debts left in « à vous » | AC 3 (a shop owing) |
| A shared day let through | AC 5 |
| Today accepted as a day that is over | AC 5 |
| A seller let in | AC 11 |
| No second factor asked | AC 11 |
| The unique key on `reversesId` dropped | `test/migrations/owner-entry.e2e-spec.ts`: refuses a second undo |
| The append-only trigger dropped | `test/migrations/owner-entry.e2e-spec.ts`: refuses every UPDATE, DELETE and TRUNCATE |
| The ledger entry booked in another transaction | AC 12 (one database transaction). The first AC 12 test did not see it: this one was added for it |
| The journal line written in another transaction | AC 12 (one database transaction) |

### Tests run

- Web, whole suite: 141 files, 2 351 tests passed.
- API unit, whole suite: 1 788 passed, 1 failed (`app-logger.spec.ts`, the folder name, see « Left open »).
- API e2e, on a private database: owner entries, the migration (up and rollback), ledger, journal, pricing settings, conventions: 6 files, 112 tests passed.
- `typecheck`, `lint` (0 errors), `lint:deps`: passed. `generate:api` leaves no diff. `launch-checklist --check`: matches.
- Not run: the full `ai-flow verify`, the other e2e files, Playwright.

Review round 1 (each new case seen red first):

- Unit: `src/payments` and `src/admin`, 313 passed. Web: `admin-*`, message, audit, api-codes and service-fee tests, 251 passed.
- E2e, on a private database: owner entries, the migration, journal: 3 files, 44 tests passed.
- `typecheck` and `lint` of api, web and openapi-client, the message, token, native-element and API checks: passed.
- Not seen in a browser: « Relire » and its sentence, « 92 jours au plus ».

### Browser check (AC 13)

Done with `cdt` on `binah-heavy binah-serve`, on the private database `binah_s0816_browser` (demo seed, three seeded orders booked in the ledger, so « à vous » started at 5 070 F), signed in as the demo admin with the second factor.

- `/fr` at 1440 px: empty page, fee form, its confirmation (5 070 F → 3 708 F and the gap line), a withdrawal of 3 000 F, 709 F refused with « 708 F au plus » and the fees-late sentence, the sheet of a line, an undo (both lines kept, amounts struck through).
- `/fr` at 390 px: the list, the withdrawal form and its confirmation in the bottom drawer. `/en` at 390 and 1440 px: the list. No horizontal overflow where measured (390 and 1101 to 1440 px).
- Console: font and CSS preload warnings only, no error.
- Fixed from the screenshots: at 1101 px in French the tenth tab cut the account's name to « Ad… » (the bar now starts at 1160 px, measured at 1159 and 1160); a « : » wrapped to the start of a line in the gap sentence (non-breaking space).
- The fee field's label changed after the server stopped (08-12's guard on the word « commission »): not seen again on screen.
- Not shown in the browser, covered by the web tests only: money missing, the same amount twice, more than MMGate holds, overlapping days, no answer.

### Left open

- Nothing here calls MMGate: what is recorded is what the owner types.
- Fees late counts quiet days too: one with no fee at MMGate and no neighbouring day left to record keeps counting.
- `apps/api/src/common/logging/app-logger.spec.ts` (« an error name that is not a type identifier is redacted ») fails in this worktree: it asserts that no output holds `awa`, and the stack holds the folder name `story-08-16-fees-and-withdrawals`. Not changed here. A `verify` run from this folder will fail on it until the worktree has a name without `awa`.

### Rollback Notes

Revert the commits: the table and the ledger entries stay, and the ledger stays right. The `.down.sql` refuses while `OwnerEntry` has one row, else drops the table, its functions, its type and its line in `_prisma_migrations`.
