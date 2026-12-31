# Spec — Story 09-05: Les litiges pour le propriétaire

## User Value

The Binah Shelf owner, alone on the guichet, sees only the disputes reader and shop did not settle, with what he needs to judge them in one screen (the listing's photos beside the reader's, the thread, the order's steps, each party's history over 12 months), and records one decision with a reason. Epic 08 executes the refund later from that record; nothing moves money here. Both parties see the decision on their pages and get a WhatsApp in their language.

## Requirements

1. « Litiges », a tab of the guichet (after « Commandes »), lists the disputes waiting for the owner: status `ESCALATED`, oldest escalation first. A dispute settled or decided is not in it. Each row: the order's ref, the shop, the reason, who escalated it (the reader, the shop, or « Système »), its age since the opening, and the last message (side, date, first 140 characters).
2. Escalation into the queue is 09-04's (already on `develop`): a party from 24 h; the hourly sweep under the cron lock `DISPUTE_ESCALATION_SWEEP` (the shop silent 48 h, or still `OPEN`/`SHOP_ANSWERED` 3 days after the opening); `CODE_CONTESTED` and a reader's 4th dispute in 90 days at the opening. Each writes one `DISPUTE_ESCALATED` journal line, « Système » for the sweep. 09-05 adds no rule there; its tests prove the queue receives them.
3. Opening a row (`/admin/disputes/{id}`) shows: the order's ref, shop, reader's name, status and steps (payée, acceptée, prête, remise, with « par Binah Shelf » for a handover confirmed by hand); the books concerned with their listing photo (`OrderItem.photoUrl`) beside the reader's photos; the whole thread; each party's counts over the 12 months before now — the reader's disputes opened, refunded, decided against them; the shop's disputes received, refunded, decided against it — numbers only, no label or score (epic 18). An order still « prête » links to « Commandes » (09-03's handover by hand).
4. The decision (`POST /v1/admin/disputes/{id}/decision`), on an `ESCALATED` dispute only: one outcome — `REFUND_ALL` (« Rembourser tout »), `REFUND_ITEMS` (« Rembourser ces livres », books ticked among the dispute's, at least one), `NO_REFUND` (« Pas de remboursement ») — with `decidedAgainst` (`SHOP`, `READER` or `NONE`) and a reason of 10 to 500 characters (plain text, tidied). Coherence: a refund is decided against the shop or no one; « Pas de remboursement » is « en faveur de la boutique » (`READER`) or « sans suite » (`NONE`). Ticking every line of the order is `REFUND_ALL`.
5. On success, in one transaction under the dispute's row lock: `DECIDED`, `outcome`, `refundItemIds` (every line for `REFUND_ALL`), `outcomeBy OWNER`, `resolvedAt` = `decidedAt` = now, `decidedById`, `decisionReason`, `decidedAgainst`; one thread entry `DECIDED` (side `OWNER`); one journal line `DISPUTE_DECIDED` (chip « Commandes ») with the reason, `before` (status, outcome null) and `after` (status, outcome, refund lines, decidedAgainst); `DISPUTE_DECIDED` queued for the reader and the shop's owner (preference « Suivi de commande », the ref and a link to their own page, never the reason). No money row, no order status change.
6. Refusals, nothing written: another decision on a decided dispute → 409 `DISPUTE_ALREADY_DECIDED`; a dispute not escalated (open between the parties, or settled) → 409 `DISPUTE_NOT_ESCALATED`; the admin is the order's buyer or its shop's owner → 409 `OWN_ORDER`; an incoherent outcome, a book outside the dispute, a line twice → 400 `DISPUTE_DECISION_INVALID`; a reason out of 10–500 or with a hidden character → 400 `VALIDATION_FAILED`; an unknown id → 404 `DISPUTE_NOT_FOUND`.
7. Every admin route is `@Roles('ADMIN')` with the guichet's second factor (10-07): a reader or a shop gets 403, signed out 401.
8. The reader's and the shop's pages show a decided dispute: « L'équipe Binah Shelf a tranché », the outcome (and the books refunded), the owner's reason, and « Le remboursement éventuel sera traité avec le paiement. » while epic 08 has not landed. `decidedAgainst` is never shown to the parties.
9. The guichet's « À traiter » sentence says how many disputes wait (« 2 litiges à trancher »), linking to « Litiges ».
10. fr and en for every text; the API sends codes only.

## Acceptance Criteria

- [ ] Given a dispute escalated by the reader and another open for 4 days, When the owner opens « Litiges », Then he sees both (the second escalated by « Système » with its journal line), and not a dispute resolved by the parties.
- [ ] Given a dispute on 1 book of 3, When the owner decides « Rembourser ces livres » for that book with a reason, Then it is `DECIDED` with `REFUND_ITEMS`, that line in `refundItemIds`, `decidedAgainst SHOP`, one `DISPUTE_DECIDED` line holds before/after and the reason, both parties see the decision, and no money row is written anywhere.
- [ ] Given a dispute unanswered by the shop for 48 h, When the escalation job runs, Then it is listed, escalated by « Système » with its journal line.
- [ ] Given a decided dispute, When the owner decides again, Then 409 `DISPUTE_ALREADY_DECIDED`.
- [ ] Given a reader or a shop, When they call the admin dispute routes, Then 403.
- [ ] Given two instances running the escalation job, When both start, Then one runs and each dispute is escalated once.
- [ ] Given « Litiges » at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then it matches board Admin-litige(-mobile) with shadcn components only.

## Edge Cases

- The reader's account deleted: the dispute stays, « Compte supprimé », the reader's counts read 0 (the opener is detached); the decision is still recorded and only the shop is told.
- A shop suspended (10-03) or without owner (seed shop): the decision is recorded; no one on the shop side is told.
- The owner's own account deleted later: `decidedById` becomes null, the decision stays (`SetNull`).
- Two decisions at once: the row lock serialises them; the second answers 409 `DISPUTE_ALREADY_DECIDED`.
- A party still writes a message after the escalation (09-04 allows it): the owner reads it; after the decision every party write answers 409 `DISPUTE_CLOSED` (09-04).
- A decided order is closed to new disputes (09-04's `DISPUTE_ALREADY_SETTLED`).

## UX

Boards Admin-litige, Admin-litige-mobile. List: rows as the guichet's queue (`desk-row` look), on a phone one column. Detail: « Annoncé, puis reçu » (listing photo beside the reader's), « Ce que chacun dit » (09-04's thread), each party's counts in one muted line, « Décision » as a `RadioGroup` (three choices; « Rembourser ces livres » reveals the books' `Checkbox`es; then « En faveur de », shown once an outcome is chosen and nothing preselected: a refund offers « Du lecteur » / « Sans suite », « Pas de remboursement » offers « De la boutique » / « Sans suite »; the confirmation restates the outcome, the number of books and the side), a `Textarea` for the reason with its counter, « Enregistrer la décision » confirmed in an `AlertOverlay` (bottom drawer on a phone). Board content left out: amounts « retenus », « Versements », delivery pickup, « Remise partielle » (epic 08). Tone: neutral, never accusing.

## Out of Scope

Executing a refund, the escrow hold and debts (epic 08: 08-04, 08-07; 09-06 absorbed); trust scores and labels from the counts (epic 18, 08-08 reads `decidedAgainst`); reopening a decision (a new dispute is closed; a mistake is fixed with the developer); a decided-disputes archive page (the journal keeps them, the detail page stays reachable from its line); new escalation rules (09-04's).
