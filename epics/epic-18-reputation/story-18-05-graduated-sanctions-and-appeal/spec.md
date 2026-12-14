# Story 18-05 — Sanctions graduées, au même rythme, avec recours

## User Value

Anyone can be sanctioned, readers and shops alike, **at the same pace** and never devastatingly: a warning first, then temporary limits, then a temporary suspension, each with an end date, each lifted early by good behaviour, each open to one appeal. A permanent shop closure is not on this ladder: it is reserved for scams (18-06).

**Must land first:** 18-01.

## Requirements

- Fault points over a rolling 90 days (the 18-01 weights), **same thresholds and durations for both parties**:

  | Step | Points in 90 days | Reader | Shop | Duration |
  |---|---|---|---|---|
  | 1 · Avertissement | ≥ 2 | private notice with the facts and one advice | same | — |
  | 2 · Limites | ≥ 4 | disputes go straight to the owner; at most 2 orders open at once | trust option off (08-08); no ranking boost (18-03); at most 10 new listings a day | 14 days |
  | 3 · Suspension | ≥ 6, **confirmed by the owner** | cannot order (open orders continue) | hidden from search and storefront, open orders continue, payouts of handed-over orders continue | 30 days |

- Recovery: a step ends at its date; earlier by « rattrapage » — 5 orders handed over without fault since the step lowers it by one; points also expire (90 days for steps, 12 months for the level).
- Appeal: once per fault or step, within 14 days, with a text; decided by the owner (alone at launch; a second admin when there is one, as bethl 66-03), outcome `UPHELD | LIFTED`; a lifted fault is voided (18-01).
- Notices in the recipient's language, never accusing: « Voici ce qui s'est passé, ce que cela change, jusqu'à quand, et comment contester. »
- The ladder is public in the FAQ (10-01), for both sides.

## Acceptance Criteria

- [ ] Given a reader and a shop each reaching 4 points in 90 days, When the job runs, Then both get step 2 for 14 days with their side's limits, and the same notice structure.
- [ ] Given a shop at 6 points, When the job runs, Then a suspension is proposed to the owner and applied only once he confirms, with an end date 30 days later.
- [ ] Given a reader at step 2 who completes 5 orders without fault, When the 5th is handed over, Then her step drops to 1.
- [ ] Given an appeal sent 15 days after a step, When submitted, Then 409; Given one in time and lifted by the owner, Then the fault is voided and the step recomputed.
- [ ] Given a second appeal on the same step, When submitted, Then 409.

## Edge Cases

- Suspension of a shop with paid orders: they continue to handover and payout; no new order.
- A step reached while an appeal is pending: applied, and lifted if the appeal is.

## Out of Scope

Permanent closure (18-06).
