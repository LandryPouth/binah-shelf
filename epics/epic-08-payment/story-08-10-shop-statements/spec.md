# Story 08-10 — Les relevés de la boutique

## User Value

A shop owner opens « Mon argent » on a phone and reads three things: what is held and why, what is available, what was already paid. Below, each movement with its order. The figures come from the ledger alone: nothing is promised that is not written there.

**Must land first:** 08-04 and 08-13 (the release, and `escrowParts`, the shop's part of an order). Not 08-06, 08-07, 08-09, 08-16, 08-17: what they write shows here by itself the day they write it.

## Requirements

- `GET /v1/seller/statements?cursor`, `@Roles('SELLER')`, for the caller's own shop, approved or suspended (`ownApprovedOrSuspendedShop`). No shop id is ever taken from the request. It writes nothing.
- **Held for you**: for each open `OrderEscrow` of the shop, the **shop's part** given by 08-13's `escrowParts(order, refundedBooksXaf)`, never the ledger's `ESCROW_HELD`, which also holds the fee the reader paid us. In three lines, each with its count and amount:
  1. to hand over (the order is not handed over yet);
  2. handed over, available after 24 h;
  3. a dispute is open, or a refund was settled and is not booked yet (`refundBookedAt` null). This line wins over the two others. Once the refund is booked, what is left is the shop's: the order goes back to line 1 or 2, at the amount left.
- **Available** = `SHOP_AVAILABLE` of the shop. Below 0: no « available », but « À rembourser : {amount} », taken from the next sales.
- **On its way** = `PAYOUT_IN_FLIGHT` of the shop. **Paid** = the sum of its `PAYOUT_SETTLED`. Each is shown only above 0.
- **The lines**: every `SHOP_AVAILABLE` entry of the shop, newest first, 30 a page, by cursor: date, what it is, its order if there is one, amount with its sign, what was available after it.

| Entry's origin | Line | Order |
|---|---|---|
| `ESCROW_RELEASE` | Commande remise | yes |
| `PAYOUT_QUEUED` | Versement: « en route », « versé », « versé en partie » or « revenu », read from the ledger's other entries of the same origin | no |
| `PAYOUT_RETURNED` | Versement revenu | no |
| `REFUND_OWED` | Remboursement au lecteur | yes |
| any other, known today or not | Correction de Binah Shelf | if it names one |

- A kind added later never breaks the page nor hides a line.
- The page answers from one snapshot: the figures and the lines agree with each other.
- Nothing about a next payout, a payout number or a day: « Prochain versement » is 08-06's component, on this page. Nothing about a debt while there is none.
- The line « Pour vous … » of the parcel's page is 08-13's.

## Numbers

Page 237. Amounts of 08-04's « Numbers ».

| # | Situation | Held for you | Available | On its way | Paid |
|---|---|---|---|---|---|
| S1 | N1 paid (L1) | 14 000 (the ledger holds 15 690) | 0 | | |
| S2 | N2 paid (L2) | 13 155 (the ledger holds 14 845) | 0 | | |
| S3 | N1 after the refund of one book of 4 000 F (L9) | 10 000 (ledger 11 170) | 0 | | |
| S4 | N2 after the same (L12) | 9 415 (ledger 10 585) | 0 | | |
| S5 | S1 and another N1 released (L5) | 14 000 | 14 000 | | |
| S6 | S5, and a third N1 released and paid out (L14) | 14 000 | 14 000 | | 14 000 |
| S7 | S6, the 14 000 F available queued | 14 000 | 0 | 14 000 | 14 000 |
| S8 | S7 comes back | 14 000 | 14 000 | | 14 000 |
| S9 | released 14 000, paid out 14 000, then 3 000 F refunded from the shop | 0 | owes 3 000 | | 14 000 |

Lines of S8, newest first: +14 000 (14 000 after), −14 000 (0), then −14 000 (14 000), +14 000 (28 000), +14 000 (14 000), when the third order was released second and paid before the last queue.

## Acceptance Criteria

- [ ] 1. Given S1 to S9, Then the figures and the lines are the table's, and each running balance equals the sum of the lines up to it.
- [ ] 2. Given any shop, Then the shop's parts plus our fees of its open orders equal its `ESCROW_HELD`, available equals `balanceOf`, and the newest line's balance is the available amount.
- [ ] 3. Given S9, Then « À rembourser : 3 000 F » shows and no « available » does; back at 0 or above, the sentence is gone.
- [ ] 4. Given another shop's order, lines or cursor, Then a shop never reads an amount, a date nor a ref of it, with any cursor (valid, of another shop, altered, too long). A line whose order is another shop's shows no ref.
- [ ] 5. Given a reader or an admin, Then 403; signed out, 401; a seller without an approved shop, 403 `SHOP_NOT_APPROVED`; a suspended shop reads its page.
- [ ] 6. Given 31 lines, Then the first page has 30 and the second 1; with two lines of the same millisecond across the cut, none is missing nor repeated; a line written between two pages changes neither the older lines nor their balances.
- [ ] 7. Given a dispute opened, or a refund owed, on a held order, Then it moves to the third line, and back out when it ends without a refund, or when the refund is booked (S3: 10 000 F in line 2).
- [ ] 8. Given an order paid before the ledger, Then it is nowhere on the page, and the page does not say 0 F for it.
- [ ] 9. Given an entry of a kind this story does not know, written in plain SQL, Then it shows as « Correction de Binah Shelf » with its amount.
- [ ] 10. Given no payout, refund nor debt exists, Then this story's sections (the figures and the lines; not 08-06's « Prochain versement ») say none of these words: no « versement », « remboursement », « à rembourser », no empty section.
- [ ] 11. Given the route called, Then no table changes, and the page for a shop with 5 000 lines and 500 open orders answers in fewer than 12 queries.
- [ ] 12. Given « Mon argent » at 390 px and 1440 px in `/fr` and `/en`, with nothing, one line, 31 lines and a debt, Then it follows boards Vendeur-releves and Vendeur-releves-mobile, shadcn components only, no horizontal overflow.

## Edge Cases

- A commit that ends late puts a line a little above one already read: it shows when the page is read again. Each balance is worked out from the lines' own order.
- « Paid » counts the payouts settled. What 08-17 finds paid later is a line « Correction »; 08-17 adds it to « paid » if the shop must read it there.
- A part paid, a part returned: « versé en partie », and the returned part is its own line.
- The ledger cannot be read: the page's error state, never a 0.

## UX

Boards Vendeur-releves and Vendeur-releves-mobile, limited to what is true today (plan.md, « The board »).

## Out of Scope

« Prochain versement », payout messages (08-06). The parcel's line (08-13). The debt's rule (08-15). PDF, exports, invoices, months and the weekly chart.
