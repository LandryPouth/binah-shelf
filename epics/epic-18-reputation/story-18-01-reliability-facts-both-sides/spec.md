# Story 18-01 — Les faits de fiabilité, des deux côtés

## User Value

Every reader and every shop gets a reliability level built only from established facts, with **one scale, the same weights, thresholds and durations on both sides**. Each person sees their own level with its reasons, until when each one counts, and how to improve it. A new account is « Nouveau », never penalised for having no history. This is the walking skeleton: facts → level → « Ma fiabilité ».

**Must land first:** nothing unmerged. It uses what is on develop (orders and handover, disputes and the owner's decision, reports, suspension, the journal).

## Requirements

### The scale (one table, both parties)

| Fact | Reader | Shop | Weight | Source on 01/01/2027 |
|---|---|---|---|---|
| Order handed over, no dispute lost | +1 | +1 | — | `Order.handedOverAt`, `Dispute` |
| Dispute decided against, by the owner | yes | yes | 1 | `Dispute.decidedAgainst` (09-05) |
| Same, bad faith ticked by the owner | yes | yes | 2, in place of 1 | `Dispute.badFaith`, **added by this story** |
| Acceptance deadline missed | — | yes | 0.5 | `Order.acceptBy`, `acceptedAt` (07-06) |
| Listing removed by the owner after a report of misleading condition or of another copy's photos | — | yes | 1 | `ListingReport` closed `REMOVED` (10-05) |
| Paid order abandoned / cancelled by the shop / never handed over | later | later | 1 | none: 08-20 |
| Pickup missed without notice | later | — | 0.5 | none: no story owns the declaration |
| Report found abusive | later | — | 1 | none: « Ignorer » does not say abusive; 18-06 |

- « Later » rows are written in no enum, no text and no code.
- A dispute the parties settle themselves, refund included, is no fault.

### What counts

- Handed over: once the 24 h dispute window is over and no dispute is open. One per (reader, shop) pair in any 30 days, the earlier first: an order waits while an earlier one of the pair, less than 30 days before it, is not judged; at least 1 000 F of books kept after the lines refunded; not if the whole order was refunded; not if the buyer owns the shop, if the order's recipient number is the shop's, or if the shop's number is one the buyer verified by code (kept 30 days). The party a dispute was decided against gets no point; the other does.
- A missed deadline: the shop had not accepted at `acceptBy`. A deadline that ends between 20:00 and 10:00 (Douala) is judged at the next 10:00. Never for a shop suspended at any time between the payment and that moment.
- Every fact and fault counts for 12 calendar months. Nothing before `RELIABILITY_SINCE` ever counts.
- A fault whose origin is reversed (the listing is restored by the owner) is voided automatically; a voided fault is neither counted nor shown.

### The level

`rate = (handed + 2.7) / (handed + faults + 3)`. Handed + weighted faults under 3: **Nouveau**, neutral. `≥ 0.95` **Très fiable**, `≥ 0.85` **Fiable**, below **À surveiller**. Computed by the API only.

### The pages

« Ma fiabilité » for a reader (`/account/reliability`) and for a shop (`/seller/reliability`): the level, the orders counted, each fault with its date and its end, how it is counted, how to improve. No percentage. No « Contester » (18-05). No route takes another person's id.

## Acceptance Criteria

- [x] 1. Given Aïcha with 5 orders handed over that count (5 shops) and no fault, When she opens « Ma fiabilité », Then she reads « Très fiable », « 5 commandes comptées » and no fault.
- [x] 2. Given a shop and a reader each with one dispute decided against them, When computed, Then both faults weigh 1 and both end 12 months after the decision; with bad faith ticked, 2 for either.
- [x] 3. Given a new shop with 0 orders, Then it is « Nouveau »; Given 1 order and 1.5 points of faults, Then still « Nouveau ».
- [x] 4. Given 4 orders of one reader at one shop within 30 days, Then 1 counts; Given the shop's number as the order's recipient number or as a number the buyer verified and still kept (30 days), or the shop's owner as the buyer, Then none does.
- [x] 5. Given a fault 12 months and 1 day old, or voided, Then it no longer counts nor shows.
- [x] 6. Given any signed-in person, When they call the routes with somebody else's id in any place, Then they get a 404 or a 400, never somebody else's facts; signed out, 401; a reader on the seller's route, 403.
- [x] 7. Given an order with an open dispute, Then it does not count yet; Given the dispute decided against the shop with part of the books refunded, Then it counts for the reader, not for the shop, and the shop has one fault; Given it refunded whole, Then it counts for nobody.
- [x] 8. Given an order paid at 22:30 (deadline 00:30), When the shop accepts at 09:00, Then no fault; When it accepts at 11:00, Then one fault of 0.5; Given the shop suspended meanwhile, Then none.
- [x] 9. Given a listing removed from « Signalement » with a report of misleading condition, Then the shop has one fault of 1; When the owner restores the listing, Then the fault is voided. Removed from « Catalogue », or for piracy only: no fault.
- [x] 10. Given the job run twice, by two instances at once, or after a crash, Then each fact and each fault exists once.
- [x] 11. Given facts before `RELIABILITY_SINCE`, Then none counts.
- [x] 12. Given a reader who deletes their account, Then their faults are erased and never written again; the shop's count does not change.
- [x] 13. Given both pages at 390 px and 1440 px, `/fr` and `/en`, Then shadcn components only, at least the height of the screen, a drawn empty state for no history.

## Edge Cases

- An account deleted then opened again starts « Nouveau »: no trace is kept of the person (18-06 decides if one is).
- A suspended shop still reads its page.
- A shop whose owner deleted their account keeps its facts.

## Out of Scope

Levels shown to others (18-02), ranking (18-03), ratings (18-04), sanctions, « Contester » and appeals (18-05), fraud signals, other shared numbers (a reader's other orders, older verifications), payout numbers and network addresses, abusive reports (18-06), advantages (18-07), notifications.
