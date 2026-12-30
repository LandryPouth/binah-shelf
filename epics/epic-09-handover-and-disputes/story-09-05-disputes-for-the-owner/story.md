# Story 09-05 — Les litiges pour le propriétaire

## Status: in-progress

Mode: **STRICT** (an admin decision on another party's order, journaled). Scout: no. Starts once **09-04** and epic 10's **10-01** (admin tab list) and **10-02** (journal) have landed.

The owner sees only what reader and shop did not settle: a « Litiges » tab on the guichet (board Admin-litige) lists disputes `ESCALATED` by a party, or by the system: still `OPEN`/`SHOP_ANSWERED` 3 days after opening, **unanswered by the shop for 48 h**, `CODE_CONTESTED` at once, or a reader's 4th dispute in 90 days (09-04, changed 14/12/2026 for epic 08's decision 12; a job under 14-04's cron lock, every hour, journal `DISPUTE_ESCALATED` by « Système »). Each row: order ref, shop, reason, age, last message; opening it shows the thread, the reader's photos **beside the listing's photos** (`OrderItem.photoUrl`), the books concerned, the order's timeline (09-02), and each party's counts over 12 months (disputes opened, refunded, decided against) — counts only, no label or score (epic 18). He records one decision with a reason (10–500), as an outcome epic 08 can execute: « Rembourser tout » (`REFUND_ALL`), « Rembourser ces livres » (`REFUND_ITEMS`, books ticked among the dispute's), or « Pas de remboursement » (`NO_REFUND`, « en faveur de la boutique » or « sans suite »), plus `decidedAgainst` (`SHOP | READER | NONE`, read by 08-08's trust option and epic 18) → `DECIDED`, journal line `DISPUTE_DECIDED` (D1, before/after), both parties notified in their language and shown the decision on their pages. He can also confirm a handover by hand there (09-03). **No money moves here**: the decision is stored with `outcome` and `refundItemIds` for 08-07 to execute through `disputes/public`; the page says « Le remboursement éventuel sera traité avec le paiement. » (fr/en) until epic 08 lands. 09-06 is absorbed by epic 08. Escalated disputes count in the « À traiter » sentence. Daily cost for the owner: only escalated rows, expected rare.

Files: `apps/api/src/disputes/{dispute-escalation.service,dispute-decision,dispute-history}.ts` (+ specs), `disputes/public` (`listForOwner`, `decide`), `apps/api/src/admin/disputes.controller.ts` (`@Roles('ADMIN')`), a migration (`Dispute.decidedAt`, `decidedById`, `decisionReason`, `decidedAgainst`; `outcome` / `refundItemIds` come with 09-04), `cron-lock-coverage.spec.ts`, `AUDIT_KINDS` (`disputes`), web `apps/web/app/[locale]/(admin)/admin/disputes/*`, the nav tab, fr/en keys, `apps/api/test/disputes-admin.e2e-spec.ts`.
Anchors: 10-03's `AlertOverlay` reason pattern, 10-02's `AUDIT_KINDS`, `CronLock`.
Avoid: any money table, refunds, payouts (09-06).

## Acceptance Criteria

- [ ] Given a dispute escalated by the reader and another open for 4 days, When the owner opens « Litiges », Then he sees both (the second escalated by « Système » with its journal line), and not a dispute resolved by the parties.
- [ ] Given a dispute on 1 book of 3, When the owner decides « Rembourser ces livres » for that book with a reason, Then it is `DECIDED` with `REFUND_ITEMS`, that line in `refundItemIds`, `decidedAgainst SHOP`, one `DISPUTE_DECIDED` line holds before/after and the reason, both parties see the decision, and no money row is written anywhere.
- [ ] Given a dispute unanswered by the shop for 48 h, When the escalation job runs, Then it is listed, escalated by « Système » with its journal line.
- [ ] Given a decided dispute, When the owner decides again, Then 409 `DISPUTE_ALREADY_DECIDED`.
- [ ] Given a reader or a shop, When they call the admin dispute routes, Then 403.
- [ ] Given two instances running the escalation job, When both start, Then one runs and each dispute is escalated once.
- [ ] Given « Litiges » at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then it matches board Admin-litige(-mobile) with shadcn components only.

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Human to-do

## Result

### Rollback Notes

- Revert the merge, then run the two runbooks in this order: `apps/api/prisma/rollbacks/20261218200100_dispute_decided_kinds.down.sql` before the reverted code starts, then `20261218200000_dispute_decisions.down.sql` once it is up (each in one transaction; lossy, as their headers say: the decision steps, their outbox rows and the decision columns go). Decided disputes keep their `DECIDED` status and outcome; applied again, the migration gives them back a whole decision (against no one, the reason pointing to the journal). See plan.md `## Rollback`.
