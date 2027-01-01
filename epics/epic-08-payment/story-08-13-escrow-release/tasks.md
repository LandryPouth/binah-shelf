# Tasks — Story 08-13

## Status: done

## Pre-Implementation

- [x] 08-04 landed; read spec.md, plan.md, 08-04's « Numbers » and « Design », 09-04's window
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step.

- [x] 1. `escrow-parts.spec.ts` and `escrow-rule.spec.ts`, then both files (pure)
- [x] 2. `openOn` in `disputes/public`, the facts in `orders/escrow-facts.ts`; `expectLedger` gets its release term
- [x] 3. `test/escrow.e2e-spec.ts`, AC 1 to 7, 9, 10, 12; then the job (`ESCROW_RELEASE_HOURS`, `ESCROW_RELEASE_ENABLED`, cron key 17), the journal kind (API and shared)
- [x] 4. AC 8; then `adminContacts`, the alert, the email in both languages, the admin's route
- [x] 5. AC 11; then the two escrow routes; `heavy pnpm run generate:api`
- [x] 6. Web: the reader's line, the shop's line, the desk's sentence and list; every text of « Screens »
- [x] 7. The mutations of the Test Plan, noted in Result
- [x] 8. Docs: `docs/deployment.md` and `.env.example` (two variables); `docs/product/business-rules.md` A8 names 08-04 and 08-13

One e2e file at a time through `binah-heavy`.

## Validation

- [x] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`: every line of « Screens »

## Human to-do

- [ ] (before: deploy) Check that the production `ADMIN` account has a confirmed address: without one, the email for orders not handed over after 7 days reaches nobody (the list in « Commandes » still shows them).

## Result

The money held for an order is released 24 h (and 5 min, on the database's clock) after the handover, once, unless a dispute is open, a refund is owed and not booked, or the amount held is not the expected one. The job (`EscrowRelease`, every 10 min, cron key 17) also marks the orders paid 7 days ago and not handed over, writes their journal line and emails each confirmed admin once. The reader, the shop and the guichet say where the money stands. No migration, no payout.

Proven on 01/01/2027, targeted only (no full suite, no `verify`): see « Runs » below; one proof per criterion in plan.md « Acceptance Traceability ».

Runs, on the tree of commit `a55472f4`, one heavy slot:

- e2e, 18 files (escrow, ledger, payments, payments-orange, payments-duplicate, service-fees, mark-paid, disputes, disputes-admin, the two handover files, journal, per-account-limits, account, account-deletion-hooks, account-emails-logs, roles, privileged-routes): 292 of 292.
- unit: API 1814 of 1814 (`CI=true`), shared 69 of 69, web 2338 of 2338, scripts 189 of 189.
- `typecheck`, `lint` (warnings only, no error), `CI=true lint:deps`, `generate:api` with no diff, `launch-checklist --check`.

Mutations: each rule broken on purpose, one at a time, and seen red, then restored.

| Rule broken | Test that turned red |
|---|---|
| 5 min margin at 0 | AC 1, AC 5 (24 h 00), AC 6 |
| open dispute ignored | AC 3, AC 5, AC 6 |
| refund owed ignored | AC 4 (not booked), disputes read before their refunds |
| disputes read after their outcomes | the disputes are read before their refunds |
| no mismatch check | AC 10 |
| write not conditional | an escrow closed by another writer is not released |
| order not locked | AC 2 (two jobs at once), AC 5 (release first) |
| first page only | AC 9 |
| one failure stops the run | AC 10 (one order failing) |
| late order told again | AC 8 |
| late after 6 days | AC 8 |
| admin with unconfirmed address emailed | AC 8 |
| buyer not checked; shop not checked | AC 11 |
| seller route without its role | AC 11: green at first (the shop check also answers 403), the test now expects the role's `FORBIDDEN` |
| admin route without its role | AC 11 |
| 24 h floor lowered | `escrow-rule.spec.ts`, `payments.boot.spec.ts` |
| refunded books ignored in the split | `escrow-parts.spec.ts` |

Changed in tests that were not this story's: `ledger-world.ts` (08-04's fixture) gained the refund and release terms; `admin-orders.test.tsx`'s API mock answers the late-orders read of « Commandes »; `templates.spec.ts`'s list of email parameters gained `count` and `refs`.

Browser check (criterion 13), 01/01/2027, `binah-heavy binah-serve` and `cdt` on the private database `binah_s0813_browser` (demo seed), simulated provider: seven orders paid through the API, handed over and aged by SQL. The scheduled job of the served API ran at 06:20: one order released (held 19 250, shop 17 500, revenue 1 750), two marked late, one email to the demo admin.

- Seen, `/fr` and `/en`: the reader's five states and the shop's five, under the total and under « Pour vous »; the desk's sentence; the list in « Commandes » (dispute open on one row, oldest first).
- Every state was opened at both 390 and 1440 px across the two languages, but one: the reader's « Votre paiement est gardé jusqu’au … » only at 390. No horizontal overflow on any page opened (`scrollWidth - clientWidth` = 0). Twelve of the pictures were looked at, not all.
- Not seen in the browser: the page with an escrow that cannot be read, and the list past 100 rows (web tests).

Left open:

- At that point: no full suite, no `verify`, no review, no evidence. All done since: see « Closure » below.
- 08-07: an order whose books are all refunded with nothing left held stays open here (neither released nor reported) until 08-07 closes it.

Review round 1 (PASS, findings and fixes in plan.md « Review findings »), 01/01/2027, targeted only:

- e2e on a fresh database: escrow, disputes, disputes-admin 61 of 61; privileged-routes and roles 15 of 15.
- unit: API `src/payments`, `src/disputes`, `src/orders`, roles coverage 481 of 481; web 16 files, 222 of 222 (escrow line, late orders, admin orders and neighbours).
- `typecheck` and `lint` (API, web; no error), `CI=true lint:deps`, `generate:api`.
- Red first: 5 e2e and 8 web cases on the old code. Red by mutation: `hours: 24` in the job; no tie-break in the page cursor.
- Not checked: no browser pass over the new lines (« en cours de versement », held with no date, two times), no full suite, no `verify`, no evidence.

Review round 2 (FAIL on one flaky test, findings and fixes in plan.md « Review findings »), 01/01/2027:

- P2-1: AC 10 and the test after it (`-t 'AC 10'`) 13 times in a row on `binah_s0813f2_test`: 13 green.
- P3-1: red first (2 unit cases, 1 e2e), then green.
- The runs after the merge of `origin/develop` are in plan.md « Merge of origin/develop ».

Browser check of the lines added in round 1 (criterion 13), 01/01/2027: `binah-heavy binah-serve` on `binah_s0813_browser` (demo seed, with a password of the check's own), `ESCROW_RELEASE_HOURS=48` so that the two times differ, simulated provider, Playwright with the installed chromium-1259. Five new orders paid through the API; their dates and amounts moved by SQL.

- Reader (under the total) and shop (under « Pour vous »), each at 390 and 1440 px in `/fr` and `/en`: two times (handed over 2 h ago; the shop reads the payout time); the 24 h window over, no report sentence (25 h); « en cours de versement » (48 h 01); past its time by more than 1 h, « gardé » with no date (49 h 30, P3-1); amount not the expected one, « gardé » with the report sentence (2 h) and without (25 h); dispute decided by the owner without refund, a date and no report sentence.
- Guichet home and « Commandes », both widths and languages: with the late list readable (sentence, list), and unreadable (`OrderEscrow` renamed for that part of the check, both late routes answering 500): the page shows without the sentence or the list.
- Reader's order and shop's parcel with the escrow unreadable: the page shows without the line.
- No horizontal overflow on any page (`scrollWidth - clientWidth` = 0).
- Every text was read from the page by the script. Looked at as pictures: 24 of the lines (four of each state, « amount not the expected one, without the report sentence » excepted), 8 of the guichet, 7 full pages.
- Not seen in the browser: the list past 100 rows (web tests), the journal's labels and the email.

Closure, 01/01/2027:

- `origin/develop` `26b6529e` (15-16) merged, no conflict; `generate:api` with no diff.
- `ai-flow verify` green on the private database `binah_s0813v_test`: `typecheck`, `test` (1482 s of the 1800 s allowed), `lint`, `lint:deps`.
- Reviews: three rounds (plan.md « Review findings »), the last one PASS with its three P3 fixed.
- AC 13 in the browser: one variant of one line was seen at 390 px only, never at 1440 px: the reader's « Votre paiement est gardé jusqu’au … D’ici là, vous pouvez signaler un souci. » with a single time. The same line with two times, longer, was seen at both widths; web tests cover the text.

### Rollback Notes

No migration. Reverting the code leaves the money held still held and the money released still released; the ledger stays right. To stop releases without a revert: `ESCROW_RELEASE_ENABLED=false`, restart (the 7-day alert goes on). A revert keeps the two journal codes of lines already written, which the journal then shows as their raw code.
