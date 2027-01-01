# Story 08-20 — Annuler une commande payée, rembourser à la main

## User Value

A shop that cannot honour a paid order cancels it, and the reader gets everything back without writing to anyone. When a shop stays silent, the owner taps « Rembourser » (owner's decision). A refund the operator refused is tried again, sent to another number, or settled another way, from one page, always with a reason. The books come back in stock.

**Must land first:** 08-07 (refunds), 08-13 (the late orders list).

**Split from 08-07 on 01/01/2027.** Useful alone. It must be merged before `MONEY_OUT=on` in production.

## Requirements

### A paid order can be cancelled

- `orders/public` gains `cancelPaidIn(tx, orderId, now)`: `PAID`, `ACCEPTED`, `READY_FOR_HANDOVER` → `CANCELLED`, with its history row. Never from `HANDED_OVER`. It does not touch money nor stock. Only `payments` calls it, in the refund's transaction.
- Until now `CANCELLED` meant « never paid ». It now has two meanings, told apart by `paidAt`: the timeline, the status text, the reader's list and the shop's parcels read it. The shop still sees a cancelled order that had been paid.
- A whole refund from a dispute (08-07) of an order not handed over cancels it too, in the same transaction. Orders refunded whole by 08-07 before this story, still « in preparation », are cancelled by the same job.

### The stock

- `inventory/public` gains `returnHolderSaleIn(tx, orderId, now)`: each sale of the order gives its copies back, by one `CANCELLATION` movement linked to its reservation, **once** (unique in the database).
- The quantity never goes above 999. A copy whose listing was deleted is skipped.
- Reason `BOOK_MISSING`: nothing is given back. A book that is not there must not be sold again; the shop corrects its own stock, and is told so.

### The shop cancels

- `POST /v1/seller/orders/{ref}/cancel` `{ reason }`, its owner, shop approved, order `PAID` or `ACCEPTED`. `reason`: `BOOK_MISSING`, `BOOK_DAMAGED`, `CANNOT_DELIVER`, `OTHER`. No free text.
- One transaction: the order cancelled, the stock, the whole refund (`SHOP_CANCELLED`). Whole = all that is still held (08-07), also after a partial refund: the escrow must be open, `refundBookedAt` may be set.
- Refused: `READY_FOR_HANDOVER` or later, 409 `ORDER_NOT_CANCELLABLE`; an open dispute, or a refund settled and not booked, 409 `ORDER_IN_DISPUTE`.

### The owner refunds an order never handed over

- In the late orders list (08-13), two buttons, one after the other:
  1. « Prévenir la boutique »: writes `refundNoticeAt` once, sends one message to the shop. From 7 days after the payment.
  2. « Rembourser »: 48 h after the notice. Whole refund, cause `NOT_HANDED_OVER_7D`, the order cancelled, the stock back.
- A suspended shop, or one without an owner: « Rembourser » at once, no notice, no 7 days; cause `OWNER`.
- Never by itself: a job refunds no late order. Handed over meanwhile: refused. A dispute open or settled and not booked: refused, the dispute decides.

### A refund that did not leave

`/admin/money/refunds`: the refunds `FAILED`, `WAITING_OWNER`, `HELD`, or all.

| Action | On | Does |
|---|---|---|
| « Renvoyer » | `FAILED`; `WAITING_OWNER` but `ABOVE_MAX` | a new disbursement of what is still owed, to the number that paid or to another one typed with the reader |
| « Relancer » | `HELD` | 08-14's `resume` |
| « Annuler l’envoi » | `QUEUED`, `HELD` | 08-14's `cancel`: the refund is `FAILED`, still owed |
| « Remboursé autrement » | `FAILED`, `WAITING_OWNER` | the owner has already paid the reader by another way: the refund is `CLOSED`, with the reason and a reference |

- Each action needs a reason of 10 to 300 characters, journaled. A new number is journaled masked.
- « Renvoyer » is refused once the old disbursement ended more than 30 days ago (08-14 has masked its number): only « Remboursé autrement » is left. An unknown one has no button: it is answered in « À vérifier » (08-17).
- « Renvoyer » and « Remboursé autrement » check, under the order's lock, that the ledger still owes exactly what the order's refunds say (08-07's rule). They differ: 409 `REFUND_BOOKS_DIFFER`, nothing is written.
- There is no « close without paying ». The reader is owed the money.
- An admin who is the buyer or owns the shop: 409 `OWN_ORDER`, on every action of this story.

### The new ledger entry

`REFUND_CLOSED`, origin the refund: `REFUNDS_PENDING` (order, shop) → `PLATFORM_REVENUE` (order, shop), for what was still owed. The reader was paid from the owner's own money, so the sum kept at MMGate becomes ours. Added as 08-04's spec asks. The order still counts as refunded in the database: it can never be refunded again.

### Who is told

- The reader: `ORDER_CANCELLED_PAID`, when the order is cancelled. The refund's own message follows (08-07).
- The shop: `REFUND_NOTICE` at the owner's notice; `ORDER_REFUNDED_SHOP` when the owner refunds.

## Numbers

| # | Case | Ledger |
|---|---|---|
| C1 | N1 cancelled by the shop | held +15 690, refunds −15 690. Sent: refunds +15 690, cash −15 690. All is 0 |
| C2 | N2 cancelled | 14 845; the shop receives nothing and pays no fee |
| C3 | R1 booked (4 520), then the owner refunds the rest | 11 170; in all 15 690 |
| C4 | R9: 9 999 sent, 5 691 owed; « Renvoyer » | one disbursement of 5 691, `retryOf` the first. Sent: refunds +5 691 |
| C5 | R9; « Remboursé autrement » | `REFUND_CLOSED`: refunds +5 691, revenue −5 691. Cash stays 15 690 − 9 999 = 5 691 = revenue |

## Acceptance Criteria

- [ ] 1. Given N1 `PAID` or `ACCEPTED`, When its shop cancels, Then C1: `CANCELLED`, each book back in stock once, one refund of 15 690 F on its way, the reader told. Clicked twice: the same answer, nothing twice. N2 gives C2.
- [ ] 2. Given `BOOK_MISSING`, Then no stock moves and the shop reads to correct it. Given the other reasons, Then it comes back; a copy at 998 with 3 sold stops at 999; a deleted listing is skipped.
- [ ] 3. Given an order ready, handed over, never paid, of another shop, or a suspended shop, Then refused (409, 409, 404, 404, 403 as the other seller routes) and nothing changes.
- [ ] 4. Given an open dispute, or one settled and not booked, Then the shop's and the owner's buttons answer 409 `ORDER_IN_DISPUTE`.
- [ ] 5. Given an order paid 7 days ago, When the owner notifies, Then one message, one line, and « Rembourser » is refused for 48 h (47 h 59: 409 `REFUND_TOO_SOON`), then refunds all. 6 days 23 h after the payment, the notice is refused.
- [ ] 6. Given the shop hands over during the 48 h, Then « Rembourser » answers 409 and the order follows 08-13. Given a handover and « Rembourser » at the same moment, Then one wins.
- [ ] 7. Given a suspended shop, Then « Rembourser » works at once, cause `OWNER`.
- [ ] 8. Given C3, Then 11 170 F; given three causes one after the other, never more than 15 690 F in all.
- [ ] 9. Given a whole refund from a dispute, not handed over, Then the order is cancelled and its stock is back in the same transaction; handed over: neither. The orders left by 08-07 are treated once.
- [ ] 10. Given C4, When « Renvoyer » is clicked twice or in two tabs, Then one disbursement of 5 691 F. Given another number with its reason, Then it goes there; the journal shows it masked; the operator is checked against the number.
- [ ] 11. Given C5, Then that entry, `CLOSED`, the reader reads « remboursé », and « Renvoyer » is refused. « Renvoyer » and « Remboursé autrement » at once: one wins.
- [ ] 12. Given a refund whose last disbursement ended 31 days ago, Then « Renvoyer » answers 409 `REFUND_TOO_OLD`. Given `ABOVE_MAX`, Then only « Remboursé autrement ». Given an unknown one, Then no action. Given a ledger that owes less than the refunds say, Then « Renvoyer » and « Remboursé autrement » answer 409 `REFUND_BOOKS_DIFFER`.
- [ ] 13. Given plain SQL, Then the database refuses: a second `CANCELLATION` for one reservation, one without a reservation or with a held quantity, `REFUND_CLOSED` on any other account or side, a `CLOSED` refund reopened or without its reference.
- [ ] 14. Given a checkout, a release, a settlement, a suspension, a stock correction or a cart hold on the same copies at the same moment, Then no deadlock; stock and ledger are right; the books' summaries follow.
- [ ] 15. Given a crash before the commit of any action, Then nothing of it remains: no order is cancelled without its refund.
- [ ] 16. Given any other person, Then 404 on every guichet route, signed out too (rule D2), and the second factor's 403 for an admin without it; signed out on the seller's route, 401; an admin who is the buyer or the shop: 409 `OWN_ORDER`. No answer, log or journal line holds a whole number, but the one the owner has just typed, in the dialog.
- [ ] 17. Given the order's page, the lists, the parcel, the late orders and the refunds page at 390 px and 1440 px, `/fr` and `/en`, Then every text of plan.md, shadcn only, no horizontal overflow.

## Edge Cases

- The order is cancelled and its refund waits for the owner (Orange): the reader reads « en cours ».
- A shop cancelling everything it sells: no sanction here (epic 18); each one is in the journal.
- The reader cannot cancel a paid order: out of scope.
- The owner says « Remboursé autrement » and did not pay: only the journal and the reader can tell. The reference is asked for that.

## UX

A quiet button on the seller's parcel; two buttons in the late orders list; one guichet page, twin of 08-19's. `AlertOverlay` for each confirmation, always with the amount.

## Out of Scope

Refunds after the release and debts (08-15); unknown disbursements (08-17); a reader cancelling; returns (epic 17); sanctions (epic 18).
