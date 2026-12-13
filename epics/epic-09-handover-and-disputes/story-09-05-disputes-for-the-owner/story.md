# Story 09-05 — Les litiges pour le propriétaire

## Status: planned

Mode: **STRICT** (an admin decision on another party's order, journaled). Scout: no. Starts once **09-04** and epic 10's **10-01** (admin tab list) and **10-02** (journal) have landed.

The owner sees only what reader and shop did not settle: a « Litiges » tab on the guichet (board Admin-litige) lists disputes `ESCALATED` by a party, or still `OPEN`/`SHOP_ANSWERED` 3 days after opening (a daily job under 14-04's cron lock escalates them, journal `DISPUTE_ESCALATED` by « Système »). Each row: order ref, shop, reason, age, last message; opening it shows the thread, photos and the order's timeline (09-02). He records one decision with a reason (10–500): « En faveur du lecteur », « En faveur de la boutique », « Partagé », or « Sans suite » → `DECIDED`, journal line `DISPUTE_DECIDED` (D1, before/after), both parties notified in their language and shown the decision on their pages. He can also confirm a handover by hand there (09-03). **No money moves**: the decision is stored with `outcome` for epic 08 to act on (09-06); the page says « Le remboursement éventuel sera traité avec le paiement. » (fr/en) until then. Escalated disputes count in the « À traiter » sentence. Daily cost for the owner: only escalated rows, expected rare.

Files: `apps/api/src/disputes/{dispute-escalation.service,dispute-decision}.ts` (+ specs), `disputes/public` (`listForOwner`, `decide`), `apps/api/src/admin/disputes.controller.ts` (`@Roles('ADMIN')`), a migration (`Dispute.outcome`, `decidedAt`, `decidedById`, `decisionReason`), `cron-lock-coverage.spec.ts`, `AUDIT_KINDS` (`disputes`), web `apps/web/app/[locale]/(admin)/admin/disputes/*`, the nav tab, fr/en keys, `apps/api/test/disputes-admin.e2e-spec.ts`.
Anchors: 10-03's `AlertOverlay` reason pattern, 10-02's `AUDIT_KINDS`, `CronLock`.
Avoid: any money table, refunds, payouts (09-06).

## Acceptance Criteria

- [ ] Given a dispute escalated by the reader and another open for 4 days, When the owner opens « Litiges », Then he sees both (the second escalated by « Système » with its journal line), and not a dispute resolved by the parties.
- [ ] Given a dispute, When the owner decides « En faveur du lecteur » with a reason, Then it is `DECIDED` with `outcome`, one `DISPUTE_DECIDED` line holds before/after and the reason, both parties see the decision, and no money row is written anywhere.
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

- Revert; the new columns are nullable.
