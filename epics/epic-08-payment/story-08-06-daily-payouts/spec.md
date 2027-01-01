# Story 08-06 — Les versements de 10 h

## User Value

Every morning at 10:00, each shop that has at least 500 F available receives one Mobile Money payout on its verified number (owner's decision 6). What it owes after a refund is deducted by the balance itself (decision 5). A payout that fails gives the money back to the shop's balance, and the next morning pays it. The shop reads on « Mon argent » what leaves next and when, or why nothing leaves.

**Must land first:** 08-04 (ledger), 08-05 (verified number), 08-14 (money going out).

**Split on 01/01/2027.** The owner's desk (the stopped gate, « Relancer », « Annuler », the list of payouts) is 08-19. Without 08-19 no money is lost: a held payout waits.

## Words

- **Available**: the balance of `SHOP_AVAILABLE` for the shop. An order held, or in dispute, is not in it.
- **Payout**: one sum for one shop and one day. It has exactly one disbursement (08-14), which may leave in several parts.
- **Pass**: one run of the batch. **Room**: what the batch may still queue within 08-14's limit of 24 h.

## Requirements

### The batch

- One job, `PAYOUT_BATCH`, cron lock 19, every 10 minutes from 10:00 to 11:50 in Africa/Douala. The first pass does the work. The later ones catch up: an API that was down, a gate restarted at 10:20, a room that frees itself. Day and hour are read on the **database's** clock, in Douala time.
- A pass queues nothing when `PAYOUT_BATCH_ENABLED=false`, when `MONEY_OUT` is off, or when the gate is stopped or missing. The money stays available.
- Candidates: every shop whose available balance is at least 500 F, the one whose latest payout, whatever its end, is the oldest first (no payout yet: counted from its first payout number; then by shop id). Reading candidates locks nothing and decides nothing: each shop is read again in its own transaction.
- One transaction per shop, READ COMMITTED, in this order:
  1. `payoutNumberReady(tx, storeId)`, the **first statement**. Null: pay nothing.
  2. The shop's row, `FOR NO KEY UPDATE`.
  3. No payout of this shop for today, none unfinished (`QUEUED`, `HELD`, `UNKNOWN`), and its number was not refused by MMGate (below).
  4. `balanceOf(SHOP_AVAILABLE, { storeId })`. The amount is the balance, 500 000 F and the batch's share of the day's limit (90 %, whole francs) at most. Under 500 F: nothing.
  5. The amount fits in the room. If not:
     - its money is due since today only: this shop waits for a later pass or the next day, and the next shop is tried;
     - it is **overdue** (500 F available at yesterday's 11:50 and no payout yesterday): while the 11:00 pass will have more room for it, it waits and the pass ends, so nothing behind it takes that room. Else it takes the room that is left, if that is 500 F or more and at least half of what it could get with no other payout in the window; the rest leaves another day and the next shop is tried. Else the pass ends. Why nobody waits for ever: plan.md, Decisions, round 3.
  6. `Disbursements.queue(tx, { kind: 'SHOP', originId: payout id, … })`, the payout's id being chosen just before.
  7. The `Payout` row.
  8. The ledger: `PAYOUT_QUEUED`.
- No provider call in it. A shop whose transaction fails is reported (`PAYOUT_BATCH_FAILED`, the shop's id only) and the others go on.
- **Above 500 000 F** (08-14's limit for one disbursement): 500 000 F today, the rest stays available and leaves another day, in another `Payout` row. Never two payouts of one shop on one day. The same when the day's limit is lowered: one payout is 90 % of it at most. A limit that leaves under 500 F queues nothing, is reported (`PAYOUT_BATCH_LIMIT_TOO_LOW`) and reads `PAUSED`.
- **Room** = 90 % of 08-14's daily limit (900 000 F of 1 000 000 F), less what was asked from MMGate in the last 24 h, less what is queued or being sent and not asked yet, payouts and refunds together. What is `HELD` or `UNKNOWN` is not taken off: it leaves only by the owner's hand, and two held payouts of 500 000 F would otherwise stop every shop's money for as long as they wait. The batch then never causes the `DAILY_LIMIT` stop by itself. The 10 % left is for the readers' refunds.

### What becomes of a payout

The hook of kind `SHOP`, registered at start, runs in 08-14's transaction.

- `maySend` answers yes only when all is true: the payout is `QUEUED`; its disbursement is the one asked; the shop's payable number **now** is the payout's number (same row, same digits). So no to a suspended shop, a changed or blocked number, a deleted owner. It reads, and takes no lock.
- `settled`:

| Outcome | Payout | Ledger (origin: the disbursement) | Journal, messages |
|---|---|---|---|
| `paid` | `PAID`, `paidXaf` = amount | `PAYOUT_SETTLED`, whole amount | `PAYOUT_SENT`; WhatsApp `PAYOUT_SENT` |
| `failed`, nothing paid | `FAILED`, the reason | `PAYOUT_RETURNED`, whole amount | `PAYOUT_FAILED` |
| `failed`, a part paid | `FAILED`, `paidXaf` = that part | `PAYOUT_SETTLED` the paid part **and** `PAYOUT_RETURNED` the unpaid one, same transaction | `PAYOUT_FAILED`; WhatsApp `PAYOUT_SENT` for the part |
| `failed`, `BAD_NUMBER` | as above | as above | also WhatsApp `PAYOUT_NUMBER_REFUSED` |
| `held`, `UNKNOWN` | `UNKNOWN` | nothing: the money stays in flight | `PAYOUT_HELD` |
| `held`, any other reason | `HELD`, the reason | nothing | `PAYOUT_HELD` |

- A failed payout is final and is never sent again. Its money is available again: the next day's batch pays it, in a new row, to the number of that day.
- **A number MMGate refuses (310)**: while the shop's payable number has the digits of its latest payout, `FAILED` with `BAD_NUMBER`, no payout is queued for it. It starts again when the shop has another number, or when the owner says the number is good (08-19 writes `numberClearedAt`).

### The shop's view

- `GET /v1/seller/payouts/next` (the shop's owner, shop approved or suspended): `{ availableXaf, state, amountXaf, at, numberMasked, last }`. The state is the first that is true:

| State | When |
|---|---|
| `WAITING` | a payout is `QUEUED`, nothing of it is being asked (its disbursement is `QUEUED`) and no send leaves: gate stopped or `MONEY_OUT` off |
| `SENDING` | a payout is `QUEUED` |
| `CHECKING` | a payout is `HELD` or `UNKNOWN` |
| `OWING` | the balance is below 0 |
| `SUSPENDED` | the shop is suspended |
| `BELOW_MIN` | the balance is from 0 to 499 F |
| `NUMBER_REFUSED` | MMGate refused this number, and no replacement with other digits is scheduled or being confirmed |
| `NO_NUMBER` | no payable number, none scheduled or being confirmed |
| `NUMBER_LATER` | no payable number, or a refused one, and a replacement scheduled; `at` = its date |
| `NUMBER_PENDING` | no payable number, or a refused one, and a replacement not confirmed yet (code, holder check, « Oui », admin) |
| `PAUSED` | gate stopped, `MONEY_OUT` off or batch disabled |
| `PLANNED` | none of these: `amountXaf` (the batch's amount, the most that leaves: a busy day may send a part), `at` = today's 10:00 until the 11:50 pass, even once past (unless today has its payout), else tomorrow's |

- `last`: the latest finished payout (`amountXaf`, `paidXaf`, `status`, `at`), or null.
- The number is always masked. No other shop's money can be asked: the route takes no parameter.

### The first number and 72 h: an open question that changes nothing here

The owner has not answered: must a shop's **first** number also wait 72 h? The rule lives behind `payoutNumberReady`. If yes, only 08-05's `confirmNumber` changes (`activeFrom`, `SCHEDULED`). Here the batch then reads null until the date, and the shop reads `NUMBER_LATER` with it. No line of 08-06 changes, whatever the answer.

## Numbers

Whole francs, worked out by hand from 08-04's « Numbers ». Debit +, credit −; each entry sums to 0.

| # | Case | Result |
|---|---|---|
| P1 | N1 released (L5): 14 000 available | queued: shop +14 000, in flight −14 000. Confirmed: in flight +14 000, cash −14 000. Available 0. Cash 15 690 − 14 000 = 1 690 = our revenue |
| P2 | N2 released (L6): 13 155 available | one payout of 13 155. Cash 14 845 − 13 155 = 1 690 |
| P3 | P1, a 311 with capacity 5 000 | calls: 14 000 refused, then 5 000, 4 999, 4 001 = 14 000. **One** `PAYOUT_SETTLED` of 14 000 |
| P4 | P3, the third part refused (403) | settled 9 999, returned 4 001; 9 999 + 4 001 = 14 000. Available 4 001: the next day's payout |
| P5 | available 499 / 500 / 501 | nothing / 500 / 501 |
| P6 | 700 000 available | 500 000 today, 200 000 the next day |
| P7 | owes 3 000, then 10 000 released | balance −3 000 + 10 000 = 7 000: one payout of 7 000 |
| P8 | L11 released: 10 000; L13: 9 415 | one payout of 19 415 |
| P9 | four shops, 500 000, 300 000, 200 000, 100 000, in this order | 500 000 + 300 000 = 800 000; 200 000 would make 1 000 000, above 900 000: it waits; 100 000 makes 900 000: queued |
| P11 | 500 000 and 400 000 `HELD` for a week, nothing asked since; 300 000 available today | room 900 000: 300 000 queued |
| P10 | 600 000 asked at 10:01 yesterday; 400 000 available today | at 10:00 room 900 000 − 600 000 = 300 000: it waits. At 10:10 room 900 000: queued |

## Acceptance Criteria

- [x] 1. Given P1 and a verified number, When the 10:00 pass runs and the job sends, Then one payout of 14 000 F exists, one disbursement of 14 000 F, the two entries of P1, available 0, `PAID`, one `PAYOUT_SENT` journal line, one WhatsApp row. The same with P2.
- [x] 2. Given P5's three shops, or a shop without a payable number (none, a code not confirmed, scheduled, blocked), When a pass runs, Then only 500 and 501 leave; no row of any kind exists for the others.
- [x] 3. Given P3, Then 14 000 F arrives in three parts, the hook is called once, one `PAYOUT_SETTLED` exists, the message says « en 3 envois ».
- [x] 4. Given a 403 or a 310 with nothing paid, Then `PAYOUT_RETURNED` 14 000, available 14 000, `FAILED` with its reason; the next day a **new** payout of 14 000 F leaves after a 403, and none after a 310 while the number is the same. Given P4, Then its two entries are in one transaction and the next day pays 4 001 F.
- [x] 5. Given the 310 of 4, When the shop's other number becomes payable, Then the next batch pays it; the shop was told once.
- [x] 6. Given P7, Then the payout is 7 000 F. Given a balance below 0, Then nothing, and the shop reads what it owes.
- [x] 7. Given P6, Then 500 000 F today, 200 000 F the next day, and never a second payout on one day, even with new money released at 10:15.
- [x] 8. Given two batches whose cron locks both pass, two passes, or a pass run twice after a lost answer, Then each shop has one payout for the day.
- [x] 9. Given P9, P10 and P11, Then those shops leave, in that order, and the gate is never stopped by `DAILY_LIMIT`.
- [x] 10. Given the gate stopped, `MONEY_OUT=off` or `PAYOUT_BATCH_ENABLED=false`, When a pass runs, Then nothing is queued, all money stays available, and the shop reads `PAUSED`. Restarted at 10:25, Then the 10:30 pass queues.
- [x] 11. Given a 305 or a 307 with three payouts queued, Then the three stay `QUEUED` (08-14), nothing is returned, and the next day's batch queues no second one for them.
- [x] 12. Given a shop suspended, its number changed or blocked, or its owner's account deleted, **before** the batch, Then nothing is queued. Given it happens **between** the queue and the call, Then no `disburse` is made, the payout is `HELD` (`ORIGIN_REFUSED`), its money stays in flight. Suspended after the handover: the release goes on (08-13), the payout does not, until the owner reinstates the shop.
- [x] 13. Given a shop with one order released and one in dispute, Then only the released one's money is paid.
- [x] 14. Given a suspension, a number change, a cancelled change, a deletion of the owner's account, a release, a settlement or a checkout at the same moment as the batch's transaction, Then one waits for the other, with no deadlock, and the ledger is right.
- [x] 15. Given a payout entry, Then its origin is a disbursement of kind `SHOP` that exists, and « settled » or « returned » says what 08-14 said: `expectLedger`'s payout term holds after every scenario. Given `settled` called with a disbursement that is not the payout's, or an amount that differs, Then it throws and nothing is written. *(08-04, « What the database does not check », the 08-06 row)*
- [x] 16. Given a crash at each point of plan.md's table, Then the state is the one of the table and no money is sent twice.
- [x] 17. Given plain SQL, Then the database refuses: a second payout for one shop and one day; a second unfinished one; a changed shop, day, amount, number or disbursement; a final row reopened; `PAID` with another amount paid; `FAILED` with the whole amount paid.
- [x] 18. Given each state of the shop's view, Then the route answers it; another shop's owner reads their own only; a reader gets the same refusal as on the other seller routes; signed out, 401. No answer, log line or journal line holds a whole number.
- [x] 19. Given « Mon argent » at 390 px and 1440 px, in `/fr` and `/en`, Then each state reads its text, with shadcn components only and no horizontal overflow.
- [x] 20. Given a reader, a shop or an admin, Then no route queues a payout or takes an amount or a number.

## Edge Cases

- Money released between 10:00 and 11:50 for a shop not paid yet today may leave in a later pass.
- A payout unfinished for days stops the shop's next ones. The shop reads « en cours de vérification ». The owner acts in 08-19; an unknown one is answered in 08-17.
- A 600 in the same 10 minutes: 08-14 waits 15 minutes and sends again. Nothing here.
- The owner's account is deleted with money available: it stays in the ledger, for the owner of Binah Shelf to settle by hand, and to record with 08-18's `SHOP_PAID_BY_HAND`.
- A shop without an owner (seed shops) has no number: never paid.

## UX

One section on `/seller/money`, « Prochain versement ». Texts in plan.md. No card: a title, one figure, two lines. Closest board: Vendeur-releves.

## Out of Scope

« Relancer », « Annuler », the gate's restart, the list of payouts (08-19); answering an unknown payout (08-17); the statements (08-10); debts covered before a refund leaves (08-15); immediate and bank payouts.
