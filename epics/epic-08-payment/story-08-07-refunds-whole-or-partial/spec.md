# Story 08-07 — Remboursements, entiers ou partiels

## User Value

When a reader is owed money, they get it back on the number they paid with, and nobody types an amount. Two cases leave by themselves here: a dispute settled for the reader (the shop agreed, 09-04, or the owner decided, 09-05), for the whole order or some of its books (owner's decision 9), and money received for an order it did not pay (late, twice, or a shop suspended meanwhile). The shop receives the rest of the order as soon as the refund is written.

**Must land first:** 08-04 (ledger), 08-13 (release, `escrowParts`), 08-14 (money going out). Not 08-05, not 08-06.

**Split on 01/01/2027.** What a person starts by hand is 08-20: the shop cancels a paid order, the owner taps « Rembourser » on a late one, the stock comes back, a failed refund is tried again. Until 08-20, a failed or waiting refund keeps its money aside and alerts the owner.

## Words

- **Refund**: one sum owed to one reader for one order and one cause. It has no disbursement while it waits for the owner, else one (several only with 08-20's retry).
- **Booked**: the money has left « held » (or « set aside ») for `REFUNDS_PENDING`. The reader is owed it, whatever happens to the sending.
- **Whole**: everything still held for the order. **Partial**: some books and their part of the reader's fee. Delivery is given back only with the whole order.

## Requirements

### What starts a refund

One job, `REFUNDS`, cron lock 20, every minute. It looks for work, then treats each case in its own transaction, which reads everything again.

| Found | Cause | Origin | Amount |
|---|---|---|---|
| An order still held, no refund booked, whose dispute ended with `REFUND_ALL` or `REFUND_ITEMS` by the shop | `DISPUTE_AGREED` | the dispute | whole, or its items |
| The same, by the owner | `DISPUTE_DECIDED` | the dispute | whole, or its items |
| A collection `SUCCEEDED` whose `orderOutcome` is `ALREADY_PAID` | `DOUBLE_PAYMENT` | the operation | all of it |
| … `SHOP_SUSPENDED` | `SHOP_SUSPENDED_PAID` | the operation | all of it |
| … any other outcome but `PAID` | `LATE_PAYMENT` | the operation | all of it |

- The last three wait until 08-04 has written the money in `SUSPENSE` for that order; a minute later they are found again.
- An order with no `OrderEscrow` (08-04's « not followed » ones, before the ledger) is never touched.
- `SHOP_CANCELLED`, `NOT_HANDED_OVER_7D` and `OWNER` are in the enum now, used by 08-20.
- One case that fails is reported (`REFUND_FAILED_TO_START`, the order's id) and the others go on.

### Amounts

- Whole = what the ledger still holds for the order: `balanceOf(ESCROW_HELD, { orderId })`. It must be what `escrowParts` gives (shop + ours); if not, nothing is written and it is reported. Not « received less refunds »: an order paid twice received 31 380 F and holds 15 690 F.
- Money set aside: the operation's own amount, never the order's whole `SUSPENSE`.
- Partial = price × quantity of the refunded lines, plus `refundedFees(order, refundedBefore, refundedNow).buyerFeeXaf` (08-03). No other proration anywhere.
- Never above what is still held: checked in the transaction, and by the database (08-04: no refund above what was received).
- The shop's fee is never given to the reader. It is simply not taken on the refunded books: 08-13's `escrowParts` shares the rest.

### One transaction per refund (READ COMMITTED)

1. The order's row, `FOR UPDATE`.
2. The shop's row, `FOR SHARE` (never stronger: see plan.md, « Why shared »).
3. `OrderEscrow`, for held money: still open (`closedAt` null), and for the job `refundBookedAt` null. Else nothing is written. 08-20's refund by hand asks for an open escrow only: it gives back the rest after a partial one (R6).
4. The cause read again (`outcomeOf`, or the operation) and the amount computed.
5. The `Refund` row and its `RefundItem` rows. Its origin is unique: a second one is refused by the database.
6. If it can leave: `Disbursements.queue(tx, { kind: 'REFUND', originId: refund id, … })`, status `QUEUED`. Else `WAITING_OWNER` with the reason, no disbursement.
7. The ledger: `REFUND_OWED`, origin the refund. `ESCROW_HELD` (order, shop) or `SUSPENSE` (order) → `REFUNDS_PENDING` (order, shop).
8. Held money: `OrderEscrow.refundBookedAt`, and `refundedBooksXaf` + the refunded books. Nothing left held (a whole refund, or all the books of an order without delivery): also `closedAt`, `closedAs = REFUNDED`. 08-13 leaves such an escrow alone (`NOTHING_HELD`) and counts on this.
9. The journal: `REFUND_CREATED`.

A partial refund that leaves money held leaves the escrow open: 08-13's next minute releases the rest, at its own time.

### The number

The refund goes to the number that paid, never to another. It waits for the owner (`WAITING_OWNER`) when:

| Reason | When |
|---|---|
| `NUMBER_UNKNOWN` | the intent's number may not be the one that paid (the paid operation is not the intent's last), or it is masked |
| `ORANGE_NUMBER` | an Orange number, while `REFUND_TO_ORANGE` is `off` (default): nobody knows yet whether another SIM may pay an Orange code (MMGate, question 15) |
| `ABOVE_MAX` | more than 500 000 F (08-14's limit for one disbursement) |

`REFUND_TO_ORANGE=on`: the same job queues the waiting `ORANGE_NUMBER` ones, same transaction, order first.

### What becomes of it

The hook of kind `REFUND`, in 08-14's transaction.

- `maySend`: the refund is `QUEUED`, this disbursement is its current one, the amount is `amountXaf − paidXaf`, and **the ledger still owes it**: `REFUNDS_PENDING` of the order is exactly the sum of what its refunds still owe. Rows and ledger are read in one statement, without a lock. They differ: no, and the refund is `HELD` for the owner.
- `settled`:

| Outcome | Refund | Ledger (origin: the disbursement) | Journal, message |
|---|---|---|---|
| `paid` | `PAID`, `paidXaf` = amount, `settledAt` | `REFUND_SETTLED`, the disbursement's amount | `REFUND_SENT`; WhatsApp to the reader |
| `failed` | `FAILED`, the reason, `paidXaf` + the part paid | `REFUND_SETTLED` for the part paid, if any | `REFUND_FAILED` |
| `held` | `HELD`, the reason (`UNKNOWN` included) | nothing | — (08-14 alerts) |

- A failed refund gives nothing back to anybody: the money stays in `REFUNDS_PENDING`, owed to the reader.
- **Alert.** 08-14 tells nobody of a failed disbursement. The job reports each refund `FAILED` or `WAITING_OWNER` to Sentry once, then every 24 h until it moves.

### What each person reads

- `GET /v1/orders/{ref}/refunds` (its buyer) and `GET /v1/seller/orders/{ref}/refunds` (its shop, approved or suspended): a list of `{ amountXaf, books, whole, cause, state, at }`, `state`: `IN_PROGRESS` or `REFUNDED`. « Failed » and « waiting » both read `IN_PROGRESS`: the money is owed and followed. The shop's answer also has `shopReceivesXaf`, from `escrowParts`. No number, no reason, no provider code.
- The reader's payment state `REFUND_DUE` (08-01) becomes « en cours », then « Remboursé le … ». « Remettre dans le panier » comes back once it is refunded.
- The dispute's texts « dû au lecteur » are replaced by the refund's state.
- 08-13's escrow state `REFUNDED` gets its text.

### The number of a deleted account

`closedWhere` (`payments/payer-number.ts`) keeps the number in clear while a refund of that order is not `PAID` or `CLOSED`, while a settled refund outcome is not booked, or while money set aside has no refund. It may be masked 30 days after the last refund's `settledAt`.

## Numbers

From 08-04's « Numbers », by hand. N1: 13 000 books + 1 000 delivery + 1 690 fee = 15 690. N2: fees shared, 845 + 845: the reader paid 14 845.

| # | Case | Refund | What is left held, and the release |
|---|---|---|---|
| R1 (L9) | N1, one book of 4 000 | 4 000 + 520 = 4 520 | 15 690 − 4 520 = 11 170 → shop 9 000 + 1 000 = 10 000, us 1 170 |
| R2 (L12) | N2, the same book | 4 000 + 260 = 4 260 | 14 845 − 4 260 = 10 585 → shop 10 000 − 585 = 9 415, us 585 + 585 = 1 170 |
| R3 | N1, whole | 15 690 | 0; closed `REFUNDED`; shop 0, us 0 |
| R4 | N2, whole | 14 845 | 0 |
| R5 | N1, all three books, not the delivery | 13 000 + 1 690 = 14 690 | 1 000 → shop 1 000, us 0 |
| R6 | R1, then whole (08-20) | 11 170; in all 4 520 + 11 170 = 15 690 | 0 |
| R7 | N1 paid late | 15 690 from `SUSPENSE` | nothing was held |
| R8 | three books of 105 F, fee 41, one by one | 119, 118, 119 (fee 14, 13, 14); in all 356 = 315 + 41 | 0 |
| R9 | R3 sent; 311 with capacity 5 000, third part refused (403) | paid 5 000 + 4 999 = 9 999; still owed 5 691 | `REFUNDS_PENDING` −5 691 |

## Acceptance Criteria

- [x] 1. Given N1 held and the shop agrees to refund the 4 000 F book, When the job runs, Then R1: one refund of 4 520 F, one disbursement of 4 520 F to the paying number, the ledger of L9, `refundedBooksXaf` 4 000; 24 h after the handover the release pays 10 000 F and 1 170 F. N2 gives R2.
- [x] 2. Given the owner decides `REFUND_ALL`, Then R3 (and R4): everything leaves, the order is closed `REFUNDED`, 08-13 never releases it. Given R5, Then 14 690 F leaves and the shop later gets 1 000 F. Given R5 on an order without delivery, Then the escrow is closed `REFUNDED` at once. Given N1 paid twice, then refunded whole by a dispute, Then two refunds of 15 690 F, one from `SUSPENSE`, one from « held », 31 380 F in all and not a franc more.
- [x] 3. Given each other `orderOutcome` of a successful collection, When 08-04 has booked it, Then one refund of the whole sum leaves with the cause of the table, `SUSPENSE` is 0 for that order, and nothing held moves. Not booked yet: nothing, then the next minute.
- [x] 4. Given the sending confirmed, Then `PAID`, L10 (`REFUNDS_PENDING` +4 520, cash −4 520), one message to the reader, one `REFUND_SENT` line.
- [x] 5. Given a 403 or a 310, Then `FAILED`, `REFUNDS_PENDING` still −4 520, the shop's money unchanged, one alert, one more 24 h later, none in between. Given R9, Then 9 999 F is booked as sent, 5 691 F stays owed. *(Run for a refund with the 403 and R9; a 310 is 08-14's `failed` too, tested there, and the refund's hook does not read the code.)*
- [x] 6. Given the same origin twice (two jobs at once, a job run again after a lost answer), Then one refund, one disbursement, one entry.
- [x] 7. Given a refund larger than what is held (an amount forced in a test), Then the service refuses it; with the check removed, the database does.
- [x] 8. Given an Orange number, a number that may not be the one that paid, or 500 001 F, Then the refund is booked and `WAITING_OWNER`, no disbursement exists, the rest of the order is released as usual, and the owner is alerted. Given `REFUND_TO_ORANGE=on`, Then the Orange ones leave at the next minute, once.
- [x] 9. Given the release and the refund of one order at the same moment, in both orders, Then the refund is booked first and the release pays the rest. An order already closed gets no refund and no entry.
- [x] 10. Given a dispute being settled, a suspension, a checkout, the shop's « Accepter », a handover or an account deletion at the same moment, Then one waits for the other, with no deadlock, and the ledger is right.
- [x] 11. Given a shop suspended after the payment, Then its readers are refunded all the same.
- [x] 12. Given a refund entry, Then its refund exists, its amount is the one of `refundedFees`, and « sent » says what 08-14 said, under a disbursement of kind `REFUND`: `expectLedger`'s refund term holds after every scenario. Given `settled` called for another refund's disbursement, or with another amount, Then it throws and nothing is written. *(08-04, « What the database does not check », both 08-07 rows)*
- [x] 13. Given an entry that lowered what the ledger owes for the order without the refund knowing (written by the test), Then `maySend` says no and nothing is sent. Given a crash at each point of plan.md's table, Then the state is the one of the table and no money leaves twice.
- [x] 14. Given plain SQL, Then the database refuses: a second refund for one origin; a changed order, shop, cause, origin, operation or amount; `paidXaf` going down or above the amount; `PAID` with less than the amount; a `PAID` refund reopened; a `QUEUED` refund without a disbursement; a refund item above its line's quantity.
- [x] 15. Given another reader, another shop or signed out, Then 404, 404, 401 on both routes; no answer, log or journal line holds a whole number or a provider code.
- [x] 16. Given an account deleted while its refund is unfinished, Then the number stays in clear until it is paid, then is masked 30 days after; an order without any refund is masked as today.
- [ ] 17. Given the reader's order page, the shop's parcel and the dispute's page at 390 px and 1440 px, `/fr` and `/en`, Then each state reads its text; « Remettre dans le panier » is there only once refunded; shadcn components only; no horizontal overflow. *(Open: web tests cover every state in both languages; the browser did not see « paid twice », « suspended shop » nor a ready order refunded whole, tasks.md « Result ».)*
- [x] 18. Given a reader, a shop or an admin, Then no route of this story starts a refund or takes an amount or a number.

## Edge Cases

- A whole refund of an order not handed over yet (« jamais remise »): the order keeps its status until 08-20, which cancels it and gives the stock back. The shop reads « ne remettez pas ce colis ».
- A dispute closed without refund (`NO_REFUND`, `RESOLVED`): nothing here; 08-13 releases.
- A refund agreed on an order already released cannot happen with 08-13's 24 h; with the release at the code (08-08) it becomes a debt: 08-15.
- The reader's line was given up by the operator and sold to somebody else: nobody can see it. The number is the one that paid, days before.
- MMGate's fees are ours: about 471 F on 15 690 F (2 % in, 1 % out, supposed). They are booked in 08-16.

## UX

Lines on existing pages, no new page. Texts in plan.md. Board: Litige, for the outcome.

## Out of Scope

By hand: cancel a paid order, « Rembourser », retry, another number, closing without sending (08-20); debts and refunds after the release (08-15); unknown disbursements (08-17); stock on a return (epic 17).
