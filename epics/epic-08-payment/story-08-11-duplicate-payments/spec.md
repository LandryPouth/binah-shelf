# Story 08-11 — Un paiement identique : attendre, puis confirmer

## User Value

MMGate refuses a request for the same amount, to the same number, within about 10 minutes of another: it may be a double payment. Most often it is not: Aïcha mistyped her secret code and tries again. Today she reads « attendez quelques minutes », tries, and is refused again until her reservation ends. With this story she knows how long to wait, can pay with another number at once, and after 5 minutes confirms that she really wants to be asked again (owner decision 10). Nothing is ever sent again without that confirmation.

**Must land first:** 08-02. Numbered last, run right after it, before readers can pay.

## Requirements

- A `600` stays what 08-01 made it: the operation is final (`CANCELLED`, `raw.kind = duplicate`), nothing was taken. No migration: the wait is read from the intent's latest operation, `settledAt + 5 min`.
- `GET …/payments/current` gains `duplicate`, null unless `failure = DUPLICATE`: `{ secondsLeft, canRetry }`. `canRetry` is false when the reservation would leave less than the operator's minimum (MTN 2 minutes, Orange 4) once the wait is over.
- `POST …/payments` takes `confirmDuplicate?: boolean`. Under the intent's lock, when the latest operation is a duplicate **and** the number is the same:
  - during the 5 minutes: 409 `PAYMENT_DUPLICATE_WAIT` with `details.secondsLeft`, confirmed or not;
  - after them, not confirmed: 409 `PAYMENT_DUPLICATE_CONFIRM`;
  - after them, confirmed: a new operation, sent with `X-MMGate-Confirm-Duplicate: 1`.
- In every other case `confirmDuplicate` changes nothing: the header is never sent. The server's own record of a `600` for that number decides, not the client. All of `begin`'s guards run each time (account, reservation, shop, number limit, Orange consent).
- Journal `PAYMENT_DUPLICATE_CONFIRMED` in the same transaction as the new operation: the reader, the order, the new operation and the one that answered `600`.
- A `600` gives its place back in `PayingNumberLimit`: no phone was asked.
- The simulated provider answers `600` to …6 without the confirmation, and the usual script with it.

## Acceptance Criteria

- [ ] 1. Given a `600`, When she looks at the page, Then she reads that a request for the same amount was just sent to this number and the time left out of 5 minutes, can pay with another number at once, and sees the same after leaving and coming back.
- [ ] 2. Given less than 5 minutes since the `600`, When the same number is sent, confirmed or not, Then 409 `PAYMENT_DUPLICATE_WAIT` with the seconds left, and `collect` is not called.
- [ ] 3. Given the 5 minutes over, When the same number is sent without the confirmation, Then 409 `PAYMENT_DUPLICATE_CONFIRM` and `collect` is not called; When she taps « Payer quand même » and confirms, Then one operation is sent with the header, one `PAYMENT_DUPLICATE_CONFIRMED` line exists, and the order can become `PAID`.
- [ ] 4. Given no `600` before, or one for another number, When `confirmDuplicate: true` is sent, Then the request leaves without the header.
- [ ] 5. Given two tabs that confirm at the same time, When both are sent, Then one operation and one header leave; Given a confirmed request answered `600`, Then a new wait of 5 minutes starts; Given one that times out, Then it is `UNKNOWN` and never sent again.
- [ ] 6. Given a reservation too short for the wait, When she looks at the page, Then there is no countdown nor « Payer quand même », and she reads to pay with another number or to order again after the reservation.
- [ ] 7. Given a refused payment, then a `600`, then a confirmation, in one hour with one number, When she tries once more, Then the number limit still has a place for her.
- [ ] 8. Given an Orange number, When she confirms, Then the overlay asks for the 3-minute checkbox and the API refuses without `consent: true`.
- [ ] 9. Given the wait, the confirmation and the « too short » screens at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then they show what plan.md lists, with shadcn components only.

## Edge Cases

- The request before was for another order of the same amount, or a relative's: the words blame nobody and claim no payment.
- The same number typed again in the « Payer avec » sheet, or from the order page: the API's 409 brings her to the payment page, which says what to do.
- She pays with another number, is refused, and comes back to the first: an ordinary request; if MMGate answers `600` again, a new wait starts.
- A `600` that carries an IDOPER: never followed, reported (08-01).
- The order ended during the wait: it says ended, with no way to retry.

## UX

No board. The « paiement non passé » page of 08-01, with the countdown of the code screen (08-02) and an `AlertOverlay` (bottom drawer on a phone).

## Out of Scope

A payout answered `600` (08-06: queued again, never confirmed by itself). Turning MMGate's check off for our orders (its question 8).
