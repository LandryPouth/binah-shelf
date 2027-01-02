# Story 08-19 — Le bureau des versements

## User Value

The owner sees on one page whether money is leaving, what is stuck and why, and decides: start again after a safety stop, send a held payout again, give its money back to the shop, or say that a refused number is good. Nobody has to open the database or call the API by hand.

**Must land first:** 08-06 (payouts), 08-14 (the gate and its doors).

**Split from 08-06 on 01/01/2027.** Useful alone: it adds no way for money to leave that 08-14 does not already guard. It must be merged before `MONEY_OUT=on` in production.

## Requirements

- A page `/admin/money/payouts` and six routes, `ADMIN` only (others: 404, as the whole guichet):

| Route | Does |
|---|---|
| `GET /v1/admin/money-out` | `{ enabled, stopped, stopCode, stopId, stoppedAt, laterStop, roomAt, queued: { count, amountXaf } }`; `laterStop`: for `RESTORE` only, which stays on screen, the latest other cause journaled since (`{ code, at }`), else null; `roomAt`: for `DAILY_LIMIT` only, when enough of the last 24 h has passed for the first waiting transfer, else null |
| `POST /v1/admin/money-out/restart` `{ reason, stopId }` | 08-14's `restart`, with the `stopId` the page showed |
| `GET /v1/admin/payouts?state=&cursor=` | `state`: `attention` (`HELD`, `UNKNOWN`, and `FAILED` / `BAD_NUMBER` still blocking its shop) or `all`; 20 a page, newest first |
| `POST /v1/admin/payouts/{id}/resume` `{ reason }` | « Relancer », on a `HELD` payout |
| `POST /v1/admin/payouts/{id}/cancel` `{ reason }` | « Annuler », on a `QUEUED` or `HELD` one: the unpaid part goes back to the shop |
| `POST /v1/admin/payouts/{id}/clear-number` `{ reason }` | « Le numéro est bon », on the shop's latest payout, `FAILED` / `BAD_NUMBER` |

- A reason of 10 to 300 characters on every action, journaled with the owner's id, in the action's own transaction.
- **Restart** is the only way money leaves again after a stop (owner's decision, 31/12). It lifts the stop shown, and no other: a newer one answers 409 `STOP_CHANGED` and the page shows it. Nothing restarts by itself.
- **Relancer**: refused 409 `PAYOUT_NOT_PAYABLE` when the shop cannot be paid now on that payout's number (suspended, number changed or blocked): it would only be held again. Refused 409 `PAYOUT_ABOVE_DAILY_LIMIT` when what is left is above the 24 h limit, and 409 `PAYOUT_NO_ROOM` when it does not fit in the 24 h now (calls made and transfers waiting): the next run would stop every send, refunds included. The row offers no button and says why, with the time it fits from when time alone frees it. Else 08-14's `resume`, then the payout is `QUEUED`, same disbursement, same number, and only what was not paid leaves. While the gate is stopped or `MONEY_OUT` off, the page says it waits, not that it was sent.
- **Annuler**: 08-14's `cancel`; its hook writes `PAYOUT_SETTLED` for a part already paid and `PAYOUT_RETURNED` for the rest. The batch pays it again if the shop is payable: at its next pass, ten minutes later at worst when the payout given up was of an earlier day.
- **An unknown payout has no button**: nobody knows whether it left. The text says so. The answer is given in « À vérifier » (08-17); the row links to it once that page exists.
- **Le numéro est bon** writes `numberClearedAt` once. It sends nothing: the batch does, at its next pass that may pay the shop.
- An admin who owns the shop cannot act on its payouts: 409 `OWN_SHOP`. The gate's restart is not concerned.
- « À traiter » has one sentence when money is stopped, one for the payouts that need a decision, each linking to the page.
- A row shows: shop, day, amount, amount sent, masked number, state, reason in plain words, and the disbursement's parts (amount, state, time). Never a whole number, never a raw code alone. A payout the operator refused promises no next one: its money went back to the shop’s balance, and the row says when the shop cannot be paid now.

## Numbers

| # | Case | Result |
|---|---|---|
| D1 | P1 (14 000) held before any call, cancelled | returned 14 000; available 14 000; next day 14 000 |
| D2 | 14 000 in three parts, 5 000 and 4 999 paid, then held | settled nothing yet; in flight −14 000. Cancelled: settled 9 999, returned 4 001 |
| D3 | D2, « Relancer » instead | one more call of 4 001; then `PAYOUT_SETTLED` 14 000, once |

## Acceptance Criteria

- [ ] 1. Given the gate stopped by a 307, When the owner restarts with a reason and the shown `stopId`, Then it is open, one journal line names them and the reason, and each queued payout leaves once. Given the button clicked twice, Then one restart; the second answers the page's fresh state, not an error.
- [ ] 2. Given a newer stop than the one shown, Then 409 `STOP_CHANGED`, nothing restarts, and the page shows the new cause.
- [ ] 3. Given D3, When « Relancer » is clicked, twice, in two tabs, Then one `resume`, one call of 4 001 F, one journal line.
- [ ] 4. Given a held payout of a suspended shop, or whose number changed, Then « Relancer » answers 409 and changes nothing; « Annuler » works.
- [ ] 5. Given D1 and D2, When cancelled, Then those entries, the payout `FAILED` with `CANCELLED`, the shop's figure is right. Twice: the second answers 409 `PAYOUT_NOT_CANCELLABLE`, nothing more is written.
- [ ] 6. Given « Annuler » and the job at once, Then either it is cancelled and nothing leaves, or it left and the button is refused. « Annuler » and « Relancer » at once: one wins.
- [ ] 7. Given an unknown payout, Then the three actions answer 409 and the page offers none.
- [ ] 8. Given a payout refused with 310, When « Le numéro est bon » is clicked, Then the next batch pays the shop on the same number, in a new payout; refused again, it blocks again.
- [ ] 9. Given a shop, a reader or signed out, Then 404 on the six routes, signed out too (rule D2); an admin without the second factor, 403; and nothing is written. Given an admin who owns the shop, Then 409 `OWN_SHOP`.
- [ ] 10. Given no reason, 9 or 301 characters, Then 400 and nothing changes.
- [ ] 11. Given the page, its states and dialogs at 390 px and 1440 px, `/fr` and `/en`, Then every text of plan.md, shadcn components only, no horizontal overflow, no whole number anywhere.
- [ ] 12. Given a crash before the commit of any action, Then nothing of it remains, journal included.

## Edge Cases

- `MONEY_OUT=off`: the page says so first; restarting stays possible and sends nothing.
- The gate stops again on the first call after a restart: the page shows the new cause; the owner is alerted as for any stop (08-14).
- Restarted after `DAILY_LIMIT` while the last 24 h are still full: it stops again at once, and nothing is lost. The page says from when there is room.
- A cancelled payout is paid again by the next pass of the batch that may pay the shop, maybe within minutes (one payout per shop per day, passes every 10 min from 10:00 to 11:50). To keep the money from leaving: block the number (08-05) or suspend the shop (10-03). The dialog says it.

## UX

Page in the guichet, in « Argent »: the first story to merge adds the tab (ORDER.md). A band at the top for the gate, then the list. `AlertOverlay` for each confirmation. Texts in plan.md.

## Out of Scope

Answering an unknown disbursement (08-17); MMGate's balance (08-09); withdrawals (08-16); refunds (08-20); a payout by hand, of an amount or to a number chosen by someone: never.
