# Story 08-18 — Les corrections du grand livre

## User Value

Some money has no line: a payment MMGate received that we never asked for, a loss a shop gives back, a payout counted as paid that never arrived. The ledger cannot be edited (rule A5). The owner now picks one of a few named corrections, reads what it will do, and writes it with a reason. « Argent » and MMGate then agree again.

**Must land first:** 08-16 (`OwnerEntry`), 08-17 (`LOSSES`, `UNMATCHED`), 08-10 (the lines of one shop).

Split from 08-09 on 01/01/2027.

## Requirements

### A payment without an order

- « Paiement sans commande »: MMGate's number, the amount, a reason. Kind `ORPHAN`, ledger origin `ORPHAN_RECEIVED`: debit `PROVIDER_CASH`, credit `UNMATCHED`. Never booked silently, never tied to an order.
- Refused: a number one of our operations has (unless it is a payment of ours that is `CANCELLED`: MMGate changed its mind, or the answer was wrong), or already recorded and not undone (`IDOPER_TAKEN`); MMGate does not say « paid » for it, or does not answer (`MMGATE_SAYS_OTHERWISE`); a payment of ours with the same amount is in doubt and has no number: it may be this one (`MAY_BE_OURS`, answer it in « À vérifier »).
- From then on 08-17's `FOLLOW` refuses a number recorded here.
- Undone, whole and once, as any `OwnerEntry`: typed wrong, or given back by hand from MMGate's dashboard. Both are the reverse entry; the reason says which.

### The other corrections

Kind `CORRECTION`, ledger origin `OWNER_CORRECTION`. Ten named ones; no free account, no free side:

| Name | Debit | Credit | At most |
|---|---|---|---|
| `IN_UNKNOWN`: MMGate has more, nobody knows why | `PROVIDER_CASH` | `UNMATCHED` | — |
| `OUT_UNKNOWN`: MMGate has less, nobody knows why | `LOSSES` | `PROVIDER_CASH` | the cash |
| `LOSS_BACK`: somebody gave a loss back to MMGate's balance | `PROVIDER_CASH` | `LOSSES` | `LOSSES` |
| `TO_SHOP`: money set apart is a shop's | `UNMATCHED` | `SHOP_AVAILABLE` | `UNMATCHED` |
| `TO_SHOP_OUR_COST`: we pay a shop for a mistake | `LOSSES` | `SHOP_AVAILABLE` | « à vous » |
| `FROM_SHOP`: a shop received too much | `SHOP_AVAILABLE` | `LOSSES` | `LOSSES` |
| `FEES_TO_SHOP`: our fees took too much | `PLATFORM_REVENUE` | `SHOP_AVAILABLE` | « à vous » |
| `FEES_FROM_SHOP`: our fees took too little | `SHOP_AVAILABLE` | `PLATFORM_REVENUE` | — |
| `GIVEN_BACK`: money set apart was given back by hand | `UNMATCHED` | `PROVIDER_CASH` | `UNMATCHED`, the cash |
| `SHOP_PAID_BY_HAND`: a shop the batch cannot pay was paid from MMGate's dashboard | `SHOP_AVAILABLE` | `PROVIDER_CASH` | what the shop has available, the cash |

- `SHOP_PAID_BY_HAND` is for a shop whose owner deleted their account, or that stays suspended: 08-06 keeps its money and no story let it out. Refused (409 `SHOP_PAYABLE`) while the shop has a payable number: the batch would pay it too. Refused while one of its payouts is unfinished.

- 500 000 F at most each. A correction naming a shop keeps its id; the shop reads the line in « Mon argent » as « Correction de Binah Shelf ».
- The three that give to a shop make money leave at the next 10:00 batch: the confirmation says so, with the shop's balance before and after. Refused for a shop the admin owns (`OWN_SHOP`), `SHOP_PAID_BY_HAND` too.
- A shop may go below 0: it owes the money, and its next payouts are smaller (rule A11). What it owes is not « à vous » until it is paid back (08-16): C4 and `FEES_FROM_SHOP` never let more be withdrawn at once.
- **Never touched by hand:** `ESCROW_HELD`, `SUSPENSE`, `REFUNDS_PENDING`, `PAYOUT_IN_FLIGHT`. Money held for an order leaves by its release or its refund, then the result is corrected on the shop or on our fees.
- As 08-16: the page chooses the id, the same tap twice is one, the same again within 24 h is asked about, the lock `owner-money`, a reason of 10 to 300 characters, one journal line (`ORPHAN_PAYMENT_BOOKED`, `LEDGER_CORRECTED`, `OWNER_ENTRY_UNDONE`) with the balances before and after, the desk's second factor. Undone whole and once: refused when its reverse would take `UNMATCHED`, `LOSSES` or the cash below 0. **An undo that gives to a shop** (of `FROM_SHOP`, `FEES_FROM_SHOP`) has one bound more, that of `TO_SHOP_OUR_COST`: refused when « à vous » would be below 0 and lower than before. Else the shop, which has paid its debt since, would be paid with other people's money.
- The shop's page of the guichet, `/admin/money/shops/{id}`: its four figures and its lines, from 08-10's reader.

## Numbers

| # | Situation | Entries | After |
|---|---|---|---|
| C1 | an orphan of 5 000 F | cash +5 000, `UNMATCHED` −5 000 | to give back 5 000 |
| C2 | C1 given back by hand | the reverse | 0 |
| C3 | 08-17's D3: 9 000 F missing at the shop | `TO_SHOP`: `UNMATCHED` +9 000, shop −9 000 | shop 9 000 available, paid at 10:00 |
| C4 | 08-17's D2: 36 000 F too much | `FROM_SHOP`: shop +36 000, `LOSSES` −36 000 | the shop owes 36 000, losses 0 |
| C5 | C4, when the shop paid 36 000 F on MMGate instead | `LOSS_BACK`: cash +36 000, `LOSSES` −36 000 | losses 0 |
| C6 | a payout of 14 000 F said « arrived », which had not | `IN_UNKNOWN` 14 000, then `TO_SHOP` 14 000 | shop 14 000 |
| C8 | a shop without an owner has 14 000 F available, paid by hand | `SHOP_PAID_BY_HAND`: shop +14 000, cash −14 000 | shop 0 |
| C9 | C4, the shop has paid back its 36 000 F from its sales and « à vous » is 708; C4 undone | the reverse would be: `LOSSES` +36 000, shop −36 000 | refused |
| C7 | revenue 5 070, fees 1 362, withdrawn 3 000: « à vous » 708 | `TO_SHOP_OUR_COST` of 709 | refused; of 708, « à vous » 0 |

## Acceptance Criteria

- [ ] 1. Given C1 and MMGate saying « paid », Then one row, one entry, one journal line. Given MMGate says anything else or nothing, Then refused, nothing written.
- [ ] 2. Given a number one of our operations has (a final one included, a `CANCELLED` payment excepted), one recorded already, or a payment in doubt of 5 000 F with no number, Then each refusal.
- [ ] 3. Given C1, When « À vérifier » is answered with the same number, Then `IDOPER_TAKEN`. Given both at the same time, Then one of the two.
- [ ] 4. Given MMGate's late answer gives an operation a number already recorded here, Then the next comparison of 08-09 lists it.
- [ ] 5. Given C2 to C9, Then the entries and figures are the table's, and after C4 « à vous » has not moved.
- [ ] 6. Given each bound of « At most », Then the amount passes and 1 F more is refused; two at once never pass it together.
- [ ] 7. Given the same id twice, another content under it, the same again within 24 h, an undo twice, Then as 08-16's criteria 6 to 8.
- [ ] 8. Given the undo of C3 after the shop was paid, Then it is written and the shop owes 9 000 F; of C1 after `GIVEN_BACK` took the 5 000, Then it is refused.
- [ ] 9. Given the admin's own shop, Then the three corrections that give and `SHOP_PAID_BY_HAND` are refused; `FROM_SHOP` is accepted. Given a shop the batch can pay, Then `SHOP_PAID_BY_HAND` answers 409 `SHOP_PAYABLE`.
- [ ] 10. Given a line in plain SQL of the two kinds on any other account or side, Then the database refuses; the walk is green, 286 cases, 49 accepted (308 and 51 with 08-20's `REFUND_CLOSED`).
- [ ] 11. Given a reader, a seller, or an admin without the second factor, Then 404, 404 and the second factor's refusal (403), signed out 404, on the shop's page too.
- [ ] 12. Given the shop after C3, Then « Mon argent » shows +9 000 F, « Correction de Binah Shelf », and nothing of the reason.
- [ ] 13. Given the pages at 390 px and 1440 px in `/fr` and `/en`, Then each text of plan.md, shadcn components only, no horizontal overflow.

## Edge Cases

- An orphan that is money *sent* from the dashboard, not received: MMGate's status does not say which way. The form asks; « parti » leads to `OUT_UNKNOWN`.
- A refund counted as paid that never arrived: `IN_UNKNOWN`, then paid by hand at MMGate, then `GIVEN_BACK`.
- A wrong release (too much to the shop): `FEES_FROM_SHOP`.

## UX

Board Admin-guichet, in « Frais et retraits » (08-16), renamed « Frais, retraits, corrections ».

## Out of Scope

Tying an orphan to an order. Paying a debt for a shop (08-15). Closing a refund paid another way (08-20). Sending money.
