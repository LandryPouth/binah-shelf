# Story 08-09 — Le rapprochement de chaque nuit et la vue de l'argent

## User Value

Every night, the owner knows whether MMGate holds the money our ledger says it holds. One tab, « Argent », shows what is held, available, on its way and earned, and names what does not add up. Nothing on it moves money: this story only reads and compares.

**Must land first:** 08-04; 08-14 (its tables are the money in flight); 08-13 (`adminContacts`, the admins' email addresses). Not 08-06, 08-07, 08-10, 08-16 nor 08-17.

Cut on 01/01/2027 from a larger 08-09 (plan.md, « Cut »): 08-16 books MMGate's fees and the owner's withdrawals, 08-17 answers the doubtful operations, 08-18 books the corrections.

## Words

- **SOLDE**: the balance MMGate answers to `GET /v2/balance`, rounded down to a whole franc.
- **Cash**: `PROVIDER_CASH`, our own count.
- **Paid, not booked yet** (P): the `SUCCEEDED` payout operations of a disbursement that is not final. The cash leaves our ledger at the disbursement's end only (08-06, 08-07), but it has left MMGate.
- **In flight, out** (Fo): the amounts of the `DISBURSE` operations in `SENDING`, `ACCEPTED`, `PENDING`, `UNKNOWN`, `REQUIRES_REVIEW`, for 48 h after their creation. We do not know whether MMGate has taken them yet. A payout stuck past 48 h explains nothing any more: if MMGate did take it, it reads `DRIFT`.
- **In flight, in** (Fi): the amounts of the `COLLECT` operations in the same states (the amount is the intent's), for 48 h after their creation. An Orange code nobody dialed stays « waiting » for ever: past 48 h it explains nothing any more.
- **Difference** (d) = SOLDE − (Cash − P).
- **Fees not booked** (M): MMGate takes its fee from our balance by itself, and no route says how much. M = the most it can be, the sum of:
  - `RECONCILIATION_FEE_MAX_BPS` (300 = 3 %), rounded up, of each `SUCCEEDED` operation, except those settled on a day of Douala that a live fee covers (08-16: an `OwnerEntry` `FEE` that undoes nothing and is not undone, `periodFrom` ≤ day ≤ `periodTo`). A day in a hole between two fees stays; an undone fee's days come back;
  - the same rate, rounded up, of each `DISBURSE` counted in Fo: MMGate may already have taken it;
  - R.
- **Rounding** (R): 1 F for each live fee. Fees are recorded in whole francs and `SOLDE` may have decimals: a residue is never an alarm.

## Requirements

### The run

- `ReconciliationRun`, one per night, at 02:00 Africa/Douala, cron lock 21. It changes no money, no operation and no order.
- In order: a snapshot of our side; the read of `SOLDE`, in no transaction; a second snapshot. If cash, P, Fo or Fi moved between the two snapshots, all is read again, 3 times at most, 1 min apart. Still moving: the try failed.
- The verdict, in this order:

| Verdict | When | Owner told |
|---|---|---|
| `MATCH` | −R ≤ d ≤ R | no |
| `IN_FLIGHT` | R < d ≤ Fi + R, or −(Fo + R) ≤ d < −R | no |
| `FEES` | −(Fo + M) ≤ d < −(Fo + R) | a sentence in « À traiter », no email; the fees said are −d − Fo, never the money under way |
| `DRIFT` | anything else | email, Sentry, journal, « À traiter » |

- MMGate unreachable, our token refused, an answer that is not a balance, or figures still moving: the run is `FAILED`, and says which of the four. A balance read that fails any other way is « not a balance », and reported (`PROVIDER_ERROR`). It is tried again each hour until 08:00, on the same row. After the 08:00 try (to 5 minutes: the database's clock may be behind the job's), still failed: the owner is told once.
- The run also lists, whatever the verdict (100 ids kept for each list, and the real count):
  1. every `COLLECT` operation `SUCCEEDED` with no `COLLECTION` entry;
  2. every `COLLECTION` entry whose operation does not exist, is not a `COLLECT`, is not `SUCCEEDED`, is of another order, of another amount, or is held when `orderOutcome` is not `PAID` (or set aside when it is);
  3. every final disbursement whose cash out (`PAYOUT_SETTLED` plus `REFUND_SETTLED` under its id) is not its paid part;
  4. the operations not final for more than 24 h.
- Lists 1, 2 or 3 not empty: told like a `DRIFT`, whatever the verdict (`RECONCILIATION_GAP`).
- Told once: one email to each admin with a confirmed address when the trouble starts or changes (a difference that is no longer the same, another count, another id, another reason for the silence), then every 7 days while it is the same. One journal line, `RECONCILIATION_DRIFT`, each time an email leaves. An email that fails is logged; « À traiter » is what lasts. No email left at all: the night is not « told », and the next one says it.
- A comparison by hand made since that email, which finds nothing wrong (`MATCH`, `IN_FLIGHT` or `FEES`, no hole), ends a difference or a hole as such a night does: the next one is said at once.
- The same difference: with a = −d − (Fo + M), the least that is surely missing, and b = −d + Fi, the most, a `DRIFT` is the one last told while a(tonight) ≤ a(told) ≤ b(tonight). So fees not recorded yet do not make it new, and a loss added since stays unsaid only within tonight's margin. Whatever narrows the night's margin may make the same loss be said once more: fees recorded (each time, daily included), a payout or a payment under way that ends or passes 48 h.
- Known limit: a `FEES` or `IN_FLIGHT` night with no hole ends the trouble, so each return to `DRIFT` is emailed again. A loss near the margin reads `FEES` some nights and `DRIFT` others; money of the owner's added on MMGate reads `IN_FLIGHT` on the nights enough money is under way in and `DRIFT` on the others (4 emails in 7 nights when they alternate). The rule is kept: silencing money is worse than one email more.
- A night with no verdict takes no gap away: « À traiter » keeps the `DRIFT` of the last comparison that had a verdict (a night's, or one by hand, made before or after the night fell silent), and dates the silence from it; « Argent » shows that gap, with its date, under the failed night. While the last comparison by hand made since that night has a verdict, it takes their place: no silence line, no kept gap, its own verdict is the one said. When a later one gets none, the last answer stands again.
- A night comparison older than the last one due (its row is not there 3 h after 02:00) is said as such: « Argent » no longer says « Cette nuit » of it, and « À traiter » says the night comparison has stopped.
- With the simulated provider, the nightly job is not scheduled and nobody is told: its balance is invented.

### « Argent »

- `GET /v1/admin/money`, `@Roles('ADMIN')`, read in one snapshot: the totals, the last run, the counts. `GET /v1/admin/money/shops?after=`: the figures of each shop, 50 a page, shops that owe first, then by available, then by id.
- `POST /v1/admin/money/compare`: one comparison by hand, kind `BY_HAND`, at most one a minute for everyone. It tells nobody: the owner is looking. It does not replace the night's.
- Totals, each on its natural side: held, set aside, available to shops (the sum of the balances above 0), owed by shops (the sum of those below 0), on its way to shops, refunds to send, our fees earned, MMGate's fees booked, withdrawn. An amount no story writes yet is not shown until it is not 0, except held, available and our fees.
- « À vous » = earned − MMGate's fees − withdrawn − what shops owe (and − `LOSSES` once 08-17 exists), never shown below 0.
- Counts: payouts and refunds `HELD` or `UNKNOWN`, operations to check, payments arrived too late this month (the outcomes 08-07 refunds as `LATE_PAYMENT`: any but `PAID`, `ALREADY_PAID` and `SHOP_SUSPENDED`). A count of 0 is not shown.
- Anyone else gets 404, signed out included (rule D2); an admin without the second factor of the last 12 h is refused (rule D3).

## Numbers

By hand, from 08-04's « Numbers ».

| # | Situation | Cash | P | Fo | Fi | M | SOLDE | d | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| R1 | L1, L5, L14, L15 (454 F of fees booked) | 1 236 | 0 | 0 | 0 | any | 1 236 | 0 | `MATCH` |
| R2 | L1 alone, no fee possible (rate set to 0) | 15 690 | 0 | 0 | 0 | 0 | 13 690 | −2 000 | `DRIFT` |
| R3 | L1 alone, MMGate took 314 F | 15 690 | 0 | 0 | 0 | 471 | 15 376 | −314 | `FEES` |
| R4 | L1 alone | 15 690 | 0 | 0 | 0 | 471 | 15 219 | −471 | `FEES` |
| R5 | L1 alone | 15 690 | 0 | 0 | 0 | 471 | 15 218 | −472 | `DRIFT` |
| R6 | L1, L5, a payout of 14 000 F `ACCEPTED`, fees known to be 0 (rate set to 0) | 15 690 | 0 | 14 000 | 0 | 0 | 1 690 | −14 000 | `IN_FLIGHT` |
| R7 | the same, 1 F less | 15 690 | 0 | 14 000 | 0 | 0 | 1 689 | −14 001 | `DRIFT` |
| R8 | 14 000 F by pieces: 5 000 paid, 4 999 `PENDING`, rate 0 | 15 690 | 5 000 | 4 999 | 0 | 0 | 10 690 | 0 | `MATCH` |
| R9 | L1, and N2 waiting for its code, rate 0 | 15 690 | 0 | 0 | 14 845 | 0 | 30 535 | +14 845 | `IN_FLIGHT` |
| R10 | R9, 1 F more | 15 690 | 0 | 0 | 14 845 | 0 | 30 536 | +14 846 | `DRIFT` |

No fee is recorded in R2 to R10: R = 0, and no payout under way adds to M when the rate is 0. 471 = 15 690 × 3 % = 470,7, rounded up. R1 is after the fees are booked: 15 690 − 14 000 − 454.

## Acceptance Criteria

- [x] 1. Given R1, When the night's run happens, Then one run is stored, `MATCH`, d = 0, and nobody is told.
- [x] 2. Given a ledger 2 000 F above `SOLDE`, no operation in flight and none since the last fees, Then `DRIFT`, −2 000, one email per admin, one report, one journal line, and « À traiter » says it. Given two more nights the same, Then no second email; Given −2 001 the next night, Then one more.
- [x] 3. Given R3 to R10, Then each verdict is the table's. `SOLDE` 15 376.90 reads 15 376, and the remainder is in the log.
- [x] 4. Given two instances at 02:00, or the job started twice, Then one run exists for the night, `SOLDE` is read once and one email leaves.
- [x] 5. Given MMGate unreachable at 02:00 and back at 04:30, Then the same row is `FAILED` at 02:00, 03:00 and 04:00, and done at 05:00; nobody is told. Given it stays down, Then one alert leaves after 08:00, and no try after it.
- [x] 6. Given a payment settled between the two snapshots, Then the figures are read again and no false `DRIFT` is stored.
- [x] 7. Given a successful collection with no entry, Then the run lists it and the owner is told, even with d = 0.
- [x] 8. Given, written in plain SQL, a `COLLECTION` entry with no operation, of a cancelled one, of another order, of 15 689 F for 15 690, or held for an `EXPIRED` outcome, Then the run lists each.
- [x] 9. Given a `SUCCEEDED` disbursement of 14 000 F with no cash line, or with 13 999, Then the run lists it; with 14 000, not. A `FAILED` one paid 9 999 with a line of 9 999: not listed.
- [x] 10. Given any run, Then no row of `LedgerTransaction`, `LedgerEntry`, `ProviderOperation`, `Disbursement`, `MoneyOutGate` nor `Order` changes, and no call but `balance` reaches MMGate.
- [x] 11. Given « Comparer maintenant » tapped twice, or by two admins at once, Then one comparison is made and the second answer says when to try again; the night's row does not move.
- [x] 12. Given the totals after L1 to L6 and a shop owing 3 000 F, Then each figure equals `totals()`, « available » and « owed » are not netted against each other, and the page's sums equal the sum over the shops.
- [x] 13. Given a reader, a seller, or an admin without the second factor, When they call each route, Then 404, 404 and the second factor's refusal (403); signed out, 404.
- [x] 14. Given « Argent » at 390 px and 1440 px in `/fr` and `/en`, Then it follows board Admin-guichet with shadcn components only, no horizontal overflow, and shows nothing about a payout, a refund, a fee or a withdrawal as long as none exists.
- [x] 15. Given any run, email, report or log, Then none holds a phone number, a name or the token.

## Edge Cases

- A wrong amount sent by MMGate (`mismatch`) reads `DRIFT`: in flight counts the amount asked only. That is wanted.
- An Orange code nobody dialed stays not final for ever (MMGate question 14). Past 48 h it is out of Fi: if it is paid one day, the surplus reads `DRIFT`, and 08-17's « demander à MMGate » books it. List 4 counts it.
- A `SOLDE` above our count is never « fees ».
- The first nights after the opening: fees are booked by nobody until 08-16. The verdict is `FEES`, not an alarm.
- A payment received before the ledger existed is in list 1. Production had none (`docs/deployment.md`).
- A run that dies in the middle leaves nothing: its row is written at the end. The next hour takes it.

## UX

Board Admin-guichet: the same title, lead and rows. Amounts in tabular figures. Texts in plan.md.

## Out of Scope

Any owner action on money (08-16, 08-17, 08-18). « Relancer », « Annuler », the restart of a stopped gate (08-19). Refunds to decide (08-20, 08-15). The lines of one shop (08-10, then 08-18). Exports and tax documents.
