# Story 09-06 — Reversement et remboursement (après l'epic 08)

## Status: parked

**Absorbed by epic 08 on 14/12/2026** (owner's decisions on the payment): the hold and release → [08-04](../../epic-08-payment/story-08-04-ledger-and-escrow/spec.md); the payout → [08-06](../../epic-08-payment/story-08-06-daily-payouts/spec.md); refunds, whole or partial, and the shop's debt → [08-07](../../epic-08-payment/story-08-07-refunds-whole-or-partial/spec.md). This story is never run; it stays as the record of what was parked.

**Parked until epic 08 (payment) is planned and its provider chosen — owner, 13/12/2026: « l'epic 8 qu'on va faire lundi avec le moyen de paiement ».** To be merged into epic 08's plan on Monday 15/12/2026, or replanned here once epic 08's ledger exists. Not run by the autonomous run.

What it must cover, from the rules (nothing decided yet):
- **A6**: an order becomes eligible for payout only after `HANDED_OVER` (09-01), or the owner's manual confirmation (09-03).
- **Hold**: an open or escalated dispute (09-04, 09-05) holds that order's payout, if the provider's contract allows it (dossier §8.4, §9.1).
- **Refund**: a decision « En faveur du lecteur » or « Partagé » (09-05) becomes a refund executed through the provider, written in the ledger (A5), journaled (D1); an admin never changes a financial result silently.
- **Cancellation**: a shop that cannot deliver, or an order never handed over, is cancelled with a refund (no automatic cancellation before this).
- **Commission**: final only once handed over (A6); the rate question of 10-06 is settled with epic 08.

## Acceptance Criteria

(to write with epic 08)

## Human to-do

- [ ] (before: deploy) Payment provider chosen and contracted; its payout and refund capabilities confirmed in writing (dossier §9.1, §16.3); legal opinion before real money.

## Result
