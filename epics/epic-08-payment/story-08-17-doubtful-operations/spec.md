# Story 08-17 — Répondre d'une opération douteuse

## User Value

Sometimes nobody knows whether money moved: MMGate did not answer, or answered another amount. Until today these operations wait for ever, and the order, the payout or the refund with them. The owner now opens « À vérifier », compares with MMGate's dashboard, and answers once. The ledger then says what really happened. Nothing leaves by itself after an answer.

**Must land first:** 08-04, 08-14, 08-07 (the `Refund` row and its `REFUNDS` job: this story adds one step to it). Not 08-06, 08-09, 08-19, 08-20 nor 08-16. 08-20 also rewrites the ledger's function: the second of the two to merge copies the other's text (ORDER.md: this one first).

Split from 08-09 on 01/01/2027.

## Words

- **In doubt**: an operation `UNKNOWN` or `REQUIRES_REVIEW`; or one whose own answer named another amount or number, while its origin has a `mismatch` and the owner has not answered for that operation yet (`ownerAnsweredAt` null). Found by the operation's own state, never by the disbursement's status.
- **Origin**: one shop's payout or one refund. It may have several disbursements: a failed one, then its retry.
- **Arrived**: the money reached the number we asked for.

## Requirements

### « À vérifier »

- `GET /v1/admin/money/review`, oldest first, 50 a page, in groups:
  1. payouts and refunds in doubt, at once;
  2. payments in doubt for more than 1 h;
  3. Orange codes nobody dialed (`COLLECT`, Orange, `REQUIRES_REVIEW`, last answer « waiting »): apart, not counted as « à vérifier », with one answer only, « demander à MMGate »;
  4. operations stuck: `SENDING`, `ACCEPTED` or `PENDING` for more than 25 h. Shown, no button. One that already has a ledger entry says so;
  5. payouts and refunds `FAILED` in the last 90 days, folded: where « MMGate l'a payé quand même » lives.
- Each row: what it is for (order or shop), the amount asked, the operator, the last two digits of the number, the time of the call, MMGate's number when we have it, what differed. Never a whole phone number.

### The answers

Every answer: `@Roles('ADMIN')`, the desk's second factor (rule D3), a reason of 10 to 300 characters, one journal line `OPERATION_RESOLVED_BY_OWNER`, and **what the page showed** (`seenState`, `seenMismatch`): if it is no longer so, 409 `OPERATION_MOVED`, nothing written. So a second tap, an old tab or a late answer of MMGate never adds to a first answer.

Refused, 409 `TOO_EARLY`, while the operation is under 10 minutes old (1 h for a payment): MMGate's answer may still come.

| Answer | For | What it does |
|---|---|---|
| **Ask MMGate** (`FOLLOW`); if we have no MMGate number, it is typed, with the amount and last two digits read beside it on the dashboard | any operation in doubt without a mismatch | it is followed again at once; MMGate's own status decides |
| **Nothing left** (`NOT_SENT`) | any operation in doubt | `CANCELLED` |
| **It arrived** (`ARRIVED`), with the amount read on the dashboard, and MMGate's number if we have none (the database asks for one) | a payout or refund `REQUIRES_REVIEW`, or with a mismatch | the amount asked is paid; a difference is booked |
| **It went to another number** (`ELSEWHERE`), with the amount | a payout or refund with a mismatch on the number | `CANCELLED`: this number got nothing; the money gone is booked as a loss |

- **A payment from a reader is never declared received by hand** (rule A4): only `FOLLOW`, then MMGate. If MMGate then says « paid », the normal path runs in the job: the order is paid if it still can be, else the money is set aside and refunded. Past 24 h, one read is made; without an end it is back in « À vérifier ».
- **MMGate is asked before the answer is written**, when we have its number: « paid » refuses `NOT_SENT`, « refused » refuses `ARRIVED` and `ELSEWHERE`, « waiting » refuses all three (409 `MMGATE_SAYS_OTHERWISE`, with what it says). MMGate does not answer at all: 409 `MMGATE_SILENT`, try later. It answers something we do not know, or we have no number: the owner's answer is taken.
- `FOLLOW` is refused when the amount is not ours (`AMOUNT_DIFFERS`), when the two digits are not (`NUMBER_DIFFERS`; not compared when the number of that try was not kept), when the number of MMGate belongs to another operation (`IDOPER_TAKEN`), or when the order has another payment under way (`OTHER_PAYMENT_UNDER_WAY`).
- **The rules of 08-14, in the transaction of the answer:**
  - a disbursement still `IN_PROGRESS` becomes `UNKNOWN`; with a mismatch cleared, every one of the origin;
  - `raw` is never rewritten;
  - a mismatch is never cleared while an operation of the origin is `SENDING`, `ACCEPTED` or `PENDING` (409 `STILL_UNDER_WAY`);
  - **one operation is answered at a time, the open one first**: while another operation of the origin is `UNKNOWN` or `REQUIRES_REVIEW`, an answer about a final one is refused (409 `OTHER_FIRST`);
  - a mismatch is cleared on every row of the origin, and **only by the answer that leaves no operation of the origin in doubt**. Before that, the answer writes its operation, its difference and its journal line, the mismatch stays, and the disbursements stay `UNKNOWN`: nothing can leave, and the row is still in « À vérifier »;
  - **a waiting retry comes first**: when the money of an earlier row arrived, its retry is cancelled in the same transaction, before anyone can see it `HELD`;
  - nothing is queued: what is left is `HELD`, `NOT_SENT`, until « Relancer » or « Annuler » (08-19, 08-20).
- **An answer is whole.** Operation, disbursements, their origin's hook, ledger, journal: one transaction. If the hook throws, nothing is written and the owner reads it.

### « MMGate l'a payé quand même »

- On a `FAILED` disbursement, when no row of its origin is still open, and once: the amount found, from 1 F to its unpaid part. The ledger takes it back: from the shop (whose balance may go below 0: it owes it), or from what **this refund** still owes the reader; the rest is a loss (it was paid twice). Never from another refund of the same order: `REFUNDS_PENDING` is kept per order, so the sum is computed per refund (plan.md, « Found paid »).
- It is written on the disbursement, `foundPaidXaf` and `foundPaidAt`. **08-14's `queue({ retryOf })` takes off the unpaid part all that was found on any row of the origin since the failed row was created**, so « Renvoyer » can never send again what was found; nothing left, the retry is refused.
- No `Payout` nor `Refund` row is touched here. A payout needs nothing: its money is already back with the shop, and the ledger takes it. A refund is brought up to date from the ledger's entries by one step this story adds to the `REFUNDS` job (plan.md, « The refund's row »); until then 08-20's desk refuses to act (`REFUND_BOOKS_DIFFER`).

### The ledger

Two accounts and two kinds, added to 08-04's closed list.

| Account | Natural side | Needs | What it is |
|---|---|---|---|
| `LOSSES` | debit | — | money gone by mistake, until somebody gives it back (08-18) |
| `UNMATCHED` | credit | — | money in our balance that is not ours and has no line of its own |

| Origin (its id) | Debit | Credit |
|---|---|---|
| `PAYOUT_DIFFERENCE` (the operation) | `LOSSES`, `PROVIDER_CASH` | `PROVIDER_CASH`, `UNMATCHED` |
| `PAYOUT_FOUND_PAID` (the disbursement) | `SHOP_AVAILABLE`, `REFUNDS_PENDING`, `LOSSES` | `PROVIDER_CASH` |

## Numbers

A shop's payout of 14 000 F (L5, then queued: 0 available, 14 000 in flight). Debit +, credit −.

| # | What MMGate really did | Entries, in order | Cash in all | Shop |
|---|---|---|---|---|
| D1 | 14 000 arrived | settled: in flight +14 000, cash −14 000 | −14 000 | 0 |
| D2 | 50 000 arrived | D1, then `LOSSES` +36 000, cash −36 000 | −50 000 | 0 |
| D3 | 5 000 arrived | D1, then cash +9 000, `UNMATCHED` −9 000 | −5 000 | 0; 9 000 to give (08-18) |
| D4 | 14 000 went to another number | `LOSSES` +14 000, cash −14 000; the payout is `HELD` | −14 000 | still 14 000 in flight |
| D5 | D4, then « Relancer », arrived | D4, then settled | −28 000 | 0 |
| D6 | nothing left, then « Annuler » | returned: in flight +14 000, shop −14 000 | 0 | 14 000 |
| D7 | failed and returned (D6), then found paid | D6, then shop +14 000, cash −14 000 | −14 000 | 0 |
| D8 | D7, but the 14 000 had left again the next morning | paid out again, then shop +14 000 | −28 000 | −14 000: it owes it |
| D9 | a refund of 4 520 F: A failed, its retry B waits, then MMGate says A paid another amount; 6 000 arrived | B cancelled (no entry); A found paid: refund owed +4 520, cash −4 520; difference: `LOSSES` +1 480, cash −1 480 | −6 000 | —; the reader is owed 0 |
| D10 | as D9 with 4 520, B had already paid a part of 2 000 | B cancelled: refund owed +2 000, cash −2 000; A found paid: refund owed +2 520, `LOSSES` +2 000, cash −4 520 | −6 520 | —; the reader is owed 0 |
| D11 | 14 000 by pieces, 5 000 paid, the next (4 999) in doubt: nothing left | `HELD`; nothing booked until « Relancer » or « Annuler » | 0 booked, 5 000 really gone | 14 000 in flight |
| D12 | a refund of 4 520 F failed, then found paid | refund owed +4 520, cash −4 520 | −4 520 | — |
| D13 | D12, but a retry had already paid it | `LOSSES` +4 520, cash −4 520 | −9 040 | — |
| D14 | a refund of 4 520 F: A failed, its retry B was asked and is in doubt, then MMGate says A was paid too, but names another number; the owner reads on the dashboard that both 4 520 arrived | B first: nothing booked yet, the mismatch stays; then A: B settled (refund owed +4 520, cash −4 520), A found paid: `LOSSES` +4 520, cash −4 520 | −9 040 | —; the reader is owed 0 |
| D15 | an order with two refunds: X of 4 520 paid by its retry, Y of 11 170 still owed; then X's first sending is found paid | `LOSSES` +4 520, cash −4 520 | −4 520 more | —; Y is still owed 11 170 |

## Acceptance Criteria

Payouts and refunds:

- [ ] 1. Given an operation `UNKNOWN` whose disbursement is still `IN_PROGRESS` (its end failed), or `UNKNOWN`, Then both are listed. Given the owner answers `NOT_SENT`, Then the operation is `CANCELLED`, `raw` is unchanged to the byte, the disbursement is `HELD`, `NOT_SENT`, its origin was told `held`, and 48 h of runs with the gate open send nothing. The same when `raw.kind` is `auth` or `duplicate`.
- [ ] 2. Given D1 on an operation under review, Then the disbursement is `SUCCEEDED`, its hook is called once with `paid`, and no difference is booked. Given a piece of 5 000 of 14 000, Then `HELD`, 5 000 paid, 9 000 unpaid, and nothing more leaves by itself.
- [ ] 3. Given D2, D3 and D4, Then the entries are the table's, under the operation, once; the mismatch is null on every row of the origin; D4's payout is `HELD`. Given D5, Then the cash is down 28 000 in all.
- [ ] 4. Given `FOLLOW` with MMGate's number on an `UNKNOWN` payout of 14 000 F, Then MMGate's « paid » settles it and its « refused » fails it, as 08-14 does; of a smaller piece, the rest is `HELD`.
- [ ] 5. Given a mismatch and an operation of the origin `ACCEPTED` or `PENDING`, When any answer is given, Then 409 and the mismatch stays.
- [ ] 6. Given D9 and D10, Then at no moment another connection reads the retry `HELD`; it is `FAILED`, `CANCELLED`, and the entries are the table's. Given the earlier row's money did not arrive, Then the retry is `HELD` and nothing leaves.
- [ ] 7. Given the hook throws during an answer, Then nothing at all is written, and the same answer works once it no longer throws.
- [ ] 8. Given D7, D8, D12 and D13, Then the entries are the table's. Given a second « found paid » on the same row, more than its unpaid part, or an open retry, Then it is refused and nothing is written. Given D12, Then « Renvoyer » (`queue` with `retryOf`) is refused, and the refund reads `PAID` within two minutes; given 2 000 found of 4 520, a retry is accepted for 2 520 and for no other amount, and if it fails, its own retry for 2 520 again. Given D9 and D10, Then a retry of B is refused, and the refund reads `PAID`, `paidXaf` 4 520 and no more. Given D15, Then Y's 11 170 F are untouched, and Y can still be sent.
- [ ] 9. Given the gate stopped, Then no answer restarts it.
- [ ] 21. Given D14, Then an answer about A before B is refused (409 `OTHER_FIRST`); the answer about B leaves the mismatch on every row and the disbursement `UNKNOWN`; the answer about A clears it, and the entries are the table's. Given B had not left: B is `FAILED`, `CANCELLED`, A is found paid, as D9. In every order of answers, no money MMGate says gone is left without an entry.

Payments:

- [ ] 10. Given a payment `UNKNOWN` for 2 h, When the owner gives MMGate's number and MMGate says « paid », Then the money is booked once: the order is paid if its copies are still held, else set aside (`SUSPENSE`), and the reader reads « à vous rembourser ». Two journal lines: the owner's and the system's.
- [ ] 11. Given any answer on a payment, Then no route reached `markPaid`: `mark-paid.e2e-spec.ts` is green, unchanged, and no answer « received » exists.
- [ ] 12. Given `NOT_SENT` on an old payment of an order that another try has paid, Then that operation is `CANCELLED` and the intent stays `SUCCEEDED`. Given no other try, the intent is `FAILED`, and the reader may cancel the order.
- [ ] 13. Given the number of another operation, another amount, other last digits, or a second payment under way, Then each refusal of the spec, and nothing written.

All:

- [ ] 14. Given the same answer sent twice, one after the other or at once, two different answers at once, or an answer while MMGate's late one is being written, Then exactly one is kept, one journal line, no deadlock; the other reads `OPERATION_MOVED`.
- [ ] 15. Given MMGate says « paid », « refused » or « waiting » at the moment of the answer, Then the refusals of the table. Given it does not answer, Then `MMGATE_SILENT` and nothing written. Given it answers something unknown, or the operation has no number, Then the owner's answer is taken. Given an Orange code never dialed, Then only `FOLLOW` is accepted.
- [ ] 16. Given an operation of 9 min 59, Then `TOO_EARLY`; of 10 min, accepted. For a payment, 59 min 59 and 60 min, on the database's clock.
- [ ] 17. Given a line in plain SQL for either new kind on any account and side not in the table, Then the database refuses it; the walk of 08-04 is green with 242 cases, 35 accepted (264 and 37 if 08-20's `REFUND_CLOSED` is there).
- [ ] 18. Given a reader, a seller, or an admin without the second factor, Then 404, 404 and the second factor's refusal (403); signed out, 404.
- [ ] 19. Given any answer, log, report or journal line, Then none holds a phone number.
- [ ] 20. Given « À vérifier » at 390 px and 1440 px in `/fr` and `/en`, Then each group and each answer reads its text, shadcn components only, no horizontal overflow; with nothing in doubt, one short line.

## Edge Cases

- MMGate's number followed by another operation already (`PAYMENT_IDOPER_TAKEN`): the operation is in doubt like any other; `NOT_SENT` closes it.
- The answer names a mismatch and the operation is already `CANCELLED` (MMGate said « refused »): it can never become paid (the database forbids it). `ARRIVED` then cancels the disbursement and books it as found paid.
- A late mismatch on an operation already `SUCCEEDED`: the database forbids reopening it. `NOT_SENT` and `ELSEWHERE` are refused (409 `ALREADY_PAID`); « It arrived », with the amount read, books the difference and clears the mismatch. If it went to another number, the owner then corrects by hand (08-18).
- The owner types the number of somebody else's payment, with the same amount and last digits: MMGate says « paid » and ours is counted. The status gives no amount nor phone number, so nothing more can be checked; the nightly comparison then shows no surplus where one was expected.
- `ARRIVED` on an operation already refused, for a payout: the shop may receive 08-06's message « versement refusé » although the money arrived. Its balance is right.
- A payment closed « nothing left » that MMGate says paid later: 08-18 books it as a payment without an order.
- Money gone elsewhere is no longer in 08-14's 24 h limit, its operation being `CANCELLED`. The gate was stopped by that mismatch, and only the owner restarts it.
- A kind with no hook: the answer is refused (`ORIGIN_NOT_READY`).
- Less than asked arrived (D3): the payout reads « paid » though 9 000 F are missing. They wait in `UNMATCHED`, shown on « Argent », and do not leave by themselves.
- A wrong answer: « nothing left » and it had: « MMGate l'a payé quand même ». « It arrived » and it had not: 08-18.

## UX

Board Admin-guichet, its rows. One overlay with two steps per answer. Texts in plan.md.

## Out of Scope

« Relancer », « Annuler », restarting the gate (08-19, 08-20). Closing an Orange code never dialed (waits for MMGate's question 14). The night's comparison (08-09). Orphan successes and other corrections (08-18). Answering many at once.
