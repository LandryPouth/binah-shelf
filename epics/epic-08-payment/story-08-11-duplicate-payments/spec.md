# Story 08-11 — Un paiement identique : attendre, puis confirmer

## User Value

MMGate refuses a request for the same amount, to the same number, within about 10 minutes of another (`600`): it may be a double payment. Most often it is not: Aïcha mistyped her secret code and tries again. Today she reads « attendez quelques minutes », tries, and is refused again until her reservation ends. With this story she knows how long to wait, can pay with another number at once, and after 5 minutes confirms that she really wants to be asked again (owner decision 10). And when an earlier order of hers has the same payment under way, or just received, she is told which one before anything is sent: she never pays twice without knowing it.

**Must land first:** 08-02. Numbered last, run right after it, before readers can pay.

## Requirements

Words used below. **Same request**: same number and same amount. **Own refusal**: this order's latest operation is a `600`, and the number and the amount to ask are the ones it was for (for a `600` with fields we did not expect, the number alone). **Other request**: a collection of the same account, same number, same amount, on another order (table below).

### This order

- A `600` stays what 08-01 made it: the operation is final (`CANCELLED`, `raw.kind = duplicate`), nothing was taken. No migration: the wait is read from the latest operation, `settledAt + 5 min`. For a `600`, `settledAt` is the database's time.
- A `600` that came with fields we did not expect (`raw.etat` is kept: an IDOPER beside it) cannot be confirmed: its wait lasts until the reservation ends.

### Another order of the same account

| Other request, on our tables | Until | What `begin` does |
|---|---|---|
| `SENDING`, `ACCEPTED`, `PENDING`, `UNKNOWN`, asked less than 10 minutes ago (`createdAt`) | those 10 minutes, or its end | nothing is sent, confirmed or not |
| the same states, asked 10 minutes to 24 hours ago | its end, or the 24 hours | sent only if she confirms, that order named |
| `SUCCEEDED` less than 10 minutes ago (`settledAt`), whatever it did for its order | those 10 minutes | the same |
| `CANCELLED`, `REQUIRES_REVIEW`, older | — | no effect |

- The rule holds for every « Payer », the first one included, not only after a `600`. When several match: the first row before the second, the second before the third, then the newest.
- Time is the database's (`databaseNow`). The check runs in `begin`'s transaction, under a new lock of the account's payments (`lockActiveAccount` is shared: two orders paid at once would not see each other).
- Another account's request is never looked for, counted nor mentioned. MMGate may still answer `600` for it; the words then say only that a request was sent to this number.

### The API

- `POST …/payments` takes `confirmDuplicate?: boolean` and `confirmOther?: { orderRef, state }`, the other request as the reader was shown it.
- Order of the guards in `begin`: account; this order's payment already open, unknown or paid (it answers, nothing sent); not payable; too late; shop suspended; **then** the wait; the confirmation; the number's limit. A dying reservation is never told to wait.
- Let the wait end at the later of: the own refusal's end, the end of the other request's 10 minutes (first row).
  - before it: 409 `PAYMENT_DUPLICATE_WAIT`, confirmed or not;
  - after it, with an own refusal or an other request, and `confirmDuplicate` not `true`, or `confirmOther` not exactly the other request found now: 409 `PAYMENT_DUPLICATE_CONFIRM`;
  - otherwise a new operation. It carries `X-MMGate-Confirm-Duplicate: 1` only with an own refusal: the server's record decides, never the client. With none, MMGate's own check stays on.
- Both 409 have `details: { here, secondsLeft, other }`: `here` = there is an own refusal; `secondsLeft` is null for `…_CONFIRM`; `other` = `{ orderRef, state: OPEN | RECEIVED }` or null.
- `…_WAIT` adds `payableAfterWait` (the reservation still leaves the operator's minimum once the wait is over) and `orangeSecondsLeft` (how long an Orange number can still be asked).
- With neither an own refusal nor an other request, both fields change nothing.
- `GET …/payments/current` gains `duplicate`, null unless `failure = DUPLICATE` and the order has not ended: `{ step, secondsLeft, canPayOther, other, holdSecondsLeft, askSecondsLeft, orangeSecondsLeft }`.
  - `step`: `CLOSED` when less than the operator's minimum (MTN 2 minutes, Orange 4) would be left at `max(now, end of the wait)`; else `WAIT` before the end of the wait; else `READY`.
  - `secondsLeft`: in `WAIT` only, rounded up. `canPayOther`: at least 2 minutes of reservation left now.
  - In whole seconds, rounded up, on the database's clock: `holdSecondsLeft`, the reservation; `askSecondsLeft`, during which this payment's number can still be asked (the reservation less its operator's minimum); `orangeSecondsLeft`, the same for an Orange number. 0 once over.
- Journal `PAYMENT_DUPLICATE_CONFIRMED`, by the reader, in the transaction of the new operation, whenever a confirmation let it go: the order, the amount, the new operation, the refused one if any, the other order and its state if any. Never the number.
- A `600` gives its place back in `PayingNumberLimit`: no phone was asked. The account's 10 « Payer » an hour still count every try.
- The simulated provider answers `600` to …6 without the confirmation, and the usual script with it.

## Acceptance Criteria

- [ ] 1. Given a `600`, When she looks at the payment page, Then she reads that a request of {amount} was just sent to {number}, that she can try again in 5 minutes at most, the time left, and can pay with another number at once; and When she leaves and comes back, reloads, or her phone's clock is wrong, Then the time left is the server's.
- [ ] 2. Given this order's latest try is a `600` less than 5 minutes old, When the same number is sent, confirmed or not, Then 409 `PAYMENT_DUPLICATE_WAIT` with the seconds left, no operation is written and `collect` is not called.
- [ ] 3. Given those 5 minutes over, When the same number is sent without the confirmation, Then 409 `PAYMENT_DUPLICATE_CONFIRM` and `collect` is not called; When she taps « Payer quand même » and confirms, Then one operation is sent with the header, one `PAYMENT_DUPLICATE_CONFIRMED` line exists without her number, and the order can become `PAID`.
- [ ] 4. Given no `600` before, or one for another number, When `confirmDuplicate: true` is sent, Then the request leaves without the header; Given a `600` for A, then a refusal for B, When A is sent again, Then it leaves at once, without the header.
- [ ] 5. Given two tabs that confirm at the same time, When both are sent, Then one operation and one header leave; Given a confirmed request answered `600`, Then a new wait of 5 minutes starts; Given one that times out, Then it is `UNKNOWN` and never sent again.
- [ ] 6. Given her order 1 has the same request under way or unknown for less than 10 minutes, When she pays order 2, with or without a `600`, confirmed or not, Then 409 `PAYMENT_DUPLICATE_WAIT` naming order 1 and `collect` is not called; she can follow order 1's payment or pay with another number; and When order 1's payment is refused, Then those 10 minutes no longer hold order 2 (its own `600`, if any, still does).
- [ ] 7. Given the same request on order 1 is older than 10 minutes and still not final, or was received less than 10 minutes ago, When she pays order 2, Then 409 `PAYMENT_DUPLICATE_CONFIRM` naming order 1 and what is known of it, and nothing is sent; When she confirms what she was shown, Then it is sent, with the header only if order 2 had its own `600`; When order 1's payment changed in between, Then 409 again with the new state.
- [ ] 8. Given orders 1 and 2 of one account, same number and amount, When both are paid at the same time, Then one operation is written and sent and the other call is a 409; Given the same between two accounts, Then neither answer says anything of the other account or its order.
- [ ] 9. Given a reservation too short for the wait, or a `600` with fields we did not expect, When she looks at the page, Then there is no countdown nor « Payer quand même »; she reads to pay with another number, or, under 2 minutes, only to order again after the reservation.
- [ ] 10. Given a `600`, When the order ends or is cancelled, the page open or reopened, Then it says the order is over, that nothing was charged for this request and that these books can be ordered again, with « Voir la commande » only.
- [ ] 11. Given the same number typed again in the sheet, from the order page or the payment page, or an old tab that taps « Payer quand même », When the API answers either 409 with `here: true`, or the answer is lost, Then she is on the payment page and it shows what `current` says now.
- [ ] 12. Given a refused payment, then a `600`, then a confirmation, in one hour with one number, When she tries once more, Then the number limit still has a place for her.
- [ ] 13. Given an Orange number, When she confirms, Then the overlay asks for the 3-minute box; When she confirms without it, Then it stays open and says so beside the box, nothing is sent; and the API refuses without `consent: true`.
- [ ] 14. Given each screen and overlay of plan.md, When rendered in `/fr` and `/en`, Then it shows the listed words, the number and the amount, with no message missing, no code nor technical word; the change at 0:00 is announced once, the seconds are not, and the keyboard focus is never lost.
- [x] 15. Given the same screens at 390 px and 1440 px, Then there is no horizontal overflow, with shadcn components only.

## Edge Cases

- The request before was a relative's, or another account's on the same phone: the words blame nobody and claim no payment.
- « Payer quand même » on a page left open: it confirms the latest `600`, even one newer than the one she saw, once its own 5 minutes are over. Accepted: the number, the amount and the question are the same.
- She confirmed for order 2 while order 1's old request was still not final, and approves both: both are paid, as the overlay said. Money for an order that ended is owed back (08-01, 08-07).
- An honest reader who wants both orders: order 1 paid, she confirms once and order 2 is asked; MMGate will probably answer `600`, then the 5 minutes and a second confirmation. Never blocked for good (plan.md, « No trap »).
- The other request has another amount (other delivery, other books): not the same request, here as for MMGate.
- The shop is suspended during the wait: the refusal comes on tap, then the page is read again.
- An answer to the read at 0:00 is lost: the page stays at 0:00, reads again every 3 s and offers no « Payer quand même » until the API says `READY`.
- A `600` that carries an IDOPER: never followed, reported (08-01).

## UX

No board. The « paiement non passé » page of 08-01, with the clock of the code screen (08-02) and an `AlertOverlay` (bottom drawer on a phone). Screens, states and final words: plan.md.

## Out of Scope

A payout answered `600` (08-06: queued again, never confirmed by itself). Turning MMGate's check off for our orders (its question 8). Two requests of different amounts for the same books. Settling an operation nobody answered (08-09).
