# Story 18-07 — La fiabilité ouvre des avantages

## User Value

The best are rewarded, on both sides. A reliable shop can be trusted by readers sooner and gets paid faster; a reliable reader is believed faster when something goes wrong. Advantages are taken away by the same ladder as sanctions (18-05), and given back the same way.

**Must land first:** 18-01, 18-05; epic 08's trust option (08-08).

## Requirements

- Trust option (08-08): eligibility becomes « shop level ≥ Fiable (or Nouveau after 2 months) and 3 handed-over orders with this reader »; it is suspended for everyone while the shop is at step ≥ 2 and comes back after.
- Reader « Très fiable »: a refund request (09-04) under 5 000 F of books does not require a photo (proof waived; the shop can still ask the owner); counts toward « Client fidèle » shown to the shop.
- Shop « Très fiable » for 6 months: proposed to the owner as « partenaire » (08-08) — a suggestion row, the owner decides.

## Acceptance Criteria

- [ ] Given a « Très fiable » reader and a damaged book of 3 000 F, When she opens a dispute, Then no photo is required.
- [ ] Given a shop at step 2, When a reader with trust on gives the code, Then the 24 h rule applies until the step ends.
- [ ] Given a shop « Très fiable » for 6 months, When the job runs, Then the owner sees a « partenaire ? » suggestion.

## Edge Cases

- A reader dropping to « À surveiller »: the waived proof stops at once.

## Out of Scope

Fee discounts per level (a later idea once the shop pays part of the fees, 08-03).
