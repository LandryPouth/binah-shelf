# Story 08-16 — Les frais MMGate et les retraits du propriétaire

## User Value

MMGate takes its fee from our balance by itself, and the owner takes our earnings out by hand, on MMGate's dashboard. Neither reaches our ledger alone. The owner records both here, in one tap each, with a reason. They read how much is really theirs, and whether the fee rate of « Réglages » is right. Nothing on this page moves real money.

**Must land first:** 08-04 (its two origins, `PROVIDER_FEE` and `OWNER_WITHDRAWAL`, exist). Not 08-09 nor 08-17.

Split from 08-09 on 01/01/2027.

## Requirements

- `OwnerEntry`, one row per thing recorded: `FEE` or `WITHDRAWAL`, an amount, a reason, who, when; for a fee, the days it covers (`periodFrom`, `periodTo`). Never changed nor deleted (trigger). Its id is the ledger's origin id.
- **A fee**: debit `PROVIDER_FEES`, credit `PROVIDER_CASH`. The days of two fees never overlap, except with one undone. `periodTo` is yesterday at the latest (Douala): a day is recorded once it is over, or its last fees would belong to no record. Refused when the cash would go below 0.
- **A withdrawal**: debit `OWNER_WITHDRAWN`, credit `PROVIDER_CASH`. Refused above « à vous ».
- **À vous** = `PLATFORM_REVENUE` − `PROVIDER_FEES` − `OWNER_WITHDRAWN` − what shops owe (the sum of their balances below 0) (− `LOSSES` once 08-17 exists), never shown below 0. By the ledger's own equality this is exactly the cash left once everybody else is paid: a withdrawal can never take the money of a reader or a shop. `PLATFORM_REVENUE` does not move, for a fee or a withdrawal.
- **Undo** (« Annuler cette ligne »): a new row, `reversesId` the first one, same amount, the reverse ledger entry, its own reason. Once per row; an undoing row is not undone: the right one is typed again. So a reverse is never above what was booked.
- **Once.** The page chooses the id before the first tap. The same id and the same content again: `already`, nothing written. The same id with another content: 409. Another id, same kind and amount within 24 h, not undone: 409 `SAME_ENTRY_RECENTLY`, unless the owner confirms it is another one.
- Every write: `@Roles('ADMIN')`, the second factor of the desk (rule D3), a reason of 10 to 300 characters, one journal line (`PROVIDER_FEE_BOOKED`, `OWNER_WITHDRAWAL_BOOKED`, `OWNER_ENTRY_UNDONE`) with the amount and « à vous » before and after, in the ledger's transaction.
- **Is the rate right?** For a period: the fee expected, `Σ round(booksXaf × providerFeeBps / 10 000)` on the orders paid in it (the rate kept on each order, half up), beside the fee recorded, and the gap. A gap is normal and never alerts: MMGate also takes a fee on the delivery, on our own fee and on refunds.
- Routes: `GET /v1/admin/money/entries?after=` (30 a page, newest first), `GET /v1/admin/money/expected-fee?from&to` (92 days at most), `POST /v1/admin/money/entries`, `POST /v1/admin/money/entries/{id}/undo`.

## Numbers

N1 paid, released, paid out: 08-04's L1, L5, L14. Debit +, credit −.

| # | Event | Cash | Fees | Withdrawn | À vous |
|---|---|---|---|---|---|
| W0 | three times L1, L5, L14: 47 070 received, 42 000 paid out | 5 070 | 0 | 0 | 5 070 |
| W1 | fees of the three orders, 3 × 454 (supposed) | −1 362 → 3 708 | +1 362 | | 3 708 |
| W2 | a withdrawal of 3 000 F | −3 000 → 708 | | +3 000 | 708 |
| W3 | a withdrawal of 709 F | | | | refused |
| W4 | W2 undone | +3 000 → 3 708 | | −3 000 → 0 | 3 708 |
| W5 | W1 typed 13 620 by mistake, with 5 070 in cash | | | | refused: the cash would be −8 550 |

Expected fee of the three orders: 3 × 390 = 1 170 F (13 000 × 3 %). Recorded 1 362 F, gap +192 F.

A shop that owes 3 000 F (refunded after its payout) in W1: « à vous » reads 708, not 3 708, until its next sales pay it back.

With L1 alone (paid, not released): cash 15 690, revenue 0, « à vous » 0: nothing can be withdrawn from money that is held.

## Acceptance Criteria

- [x] 1. Given W0 and W1, When the owner records 3 000 F withdrawn with a reason, Then one entry takes 3 000 F from `PROVIDER_CASH` to `OWNER_WITHDRAWN`, revenue stays 5 070, « à vous » reads 708, and one journal line holds both figures and the reason.
- [x] 2. Given W3, or 1 F with L1 alone, Then 409 `ABOVE_YOUR_SHARE` with the amount possible, and nothing is written.
- [x] 3. Given a shop owing 3 000 F in W1, Then 708 F can be withdrawn and 709 not. Given two withdrawals of 2 000 F at the same time with 3 708 possible, Then one is recorded and the other refused.
- [x] 4. Given W1, Then one entry, debit `PROVIDER_FEES`, credit `PROVIDER_CASH`; the page reads recorded 1 362, expected 1 170, gap +192. Given W5, Then refused.
- [x] 5. Given a fee for 1 to 15 January, When another is recorded for 15 to 20 January, Then 409 `PERIOD_OVERLAP`; for 16 to 20, it is accepted; for days up to today, 409 `PERIOD_NOT_OVER`; for 1 to 15 after the first was undone, accepted.
- [x] 6. Given « Enregistrer » tapped twice, the same request sent again after a lost answer, or in two tabs with the same id, Then one row, one entry, one journal line.
- [x] 7. Given the same id with another amount, Then 409 and nothing moves. Given another id, the same kind and amount within 24 h, Then 409 `SAME_ENTRY_RECENTLY`; confirmed, it is recorded.
- [x] 8. Given W4, Then the reverse entry exists under its own origin, the first row and entry are unchanged. Given a second undo of it, at once or later, or the undo of an undoing row, Then 409 and nothing is written.
- [x] 9. Given a withdrawal and a fee recorded at the same time, Then they queue, and neither takes « à vous » or the cash below 0.
- [x] 10. Given in plain SQL an amount of 0, a fee without days, days backwards, two rows undoing the same one, an UPDATE or a DELETE, Then the database refuses.
- [x] 11. Given a reader, a seller, or an admin without the second factor, Then 404, 404 and the second factor's refusal (403); signed out, 404; nothing is written.
- [x] 12. Given a refused or failed ledger line, Then no `OwnerEntry` and no journal line exist.
- [x] 13. Given the page at 390 px and 1440 px in `/fr` and `/en`, Then each text of plan.md shows, shadcn components only, no horizontal overflow; while nothing is recorded, one short line says so.

## Edge Cases

- The owner already took more than « à vous » on the dashboard: the record is refused, and the page says to put the difference back at MMGate. The night's comparison (08-09) keeps saying the gap. Money of the shops is never written as ours.
- A refund after a release (08-07, 08-15) may lower revenue just after a withdrawal: « à vous » then reads 0, and the page says by how much it is short.
- Fees not recorded for more than 7 days: the withdrawal form says so, since « à vous » is then too high by those fees. It warns, it does not refuse.
- A fee on a refunded order: recorded like any other, it is ours.
- Days are days in Douala.

## UX

Rows as on board Admin-guichet; the form and its confirmation are one overlay with two steps, as « Réglages » (08-12).

## Out of Scope

Moving money at MMGate. The nightly comparison (08-09). Any other correction (08-18). Exports, tax documents.
