# Story 09-02 — Suivre sa commande

## Status: planned

Mode: **STANDARD** (reads and messages on existing statuses; no new rule). Scout: no. Starts once **09-01** has landed (it adds `HANDED_OVER`).

The reader's order page and the shop's parcel page show the order's timeline (board Suivi): « Payée · Acceptée · Prête · Remise », each with its date and time in Africa/Douala, for delivery and pickup alike (07-08's two modes; the wording follows the mode: « Prête à être livrée » / « Prête au retrait »). The current step is marked, later ones are muted; a cancelled or expired order shows its end instead. At each step the reader gets a WhatsApp message through `notifications/public` (epic 11) **only** if « Suivi de commande sur WhatsApp » (11-03) is on: `ORDER_ACCEPTED`, `ORDER_READY`, `ORDER_HANDED_OVER`, one template per kind and language (the reader's `User.locale`). A message never carries the handover code (Assumption (owner absent 13/12), plan question 6); it says « votre code est dans l'application » and links to the order page. 11-07's « En route » tile reads the same step names.

Files: `apps/api/src/orders/order-timeline.ts` (+ spec: the steps from the status history), the reader and seller order DTOs (`timeline`), `orders.service.ts` / `seller-parcel.service.ts` (calls to `notify()` after commit, on 07-06's accept, 07-07's ready and 09-01's handover), `apps/web/components/orders/order-timeline.tsx` (+ test), `apps/web/messages/{fr,en}.json` (`orderTimeline.*`), the outbox kinds in `notifications`, `apps/api/test/order-tracking.e2e-spec.ts`.
Anchors: `notify(`, `NotificationPreference`, `ORDER_STATUS` labels in `packages/shared/src/orders.ts`, 12-08's handover facts.
Avoid: the transitions themselves (`order-transitions.ts`), the code (09-01), money.

WhatsApp contact (from 09-01's review): 11-08's « Écrire à la boutique » closes at `HANDED_OVER`. Decide whether the timeline keeps it after the handover.

Status history: the dates come from columns the order already has or gains here (`paidAt`, `acceptedAt`, `readyAt`, `handedOverAt`); if one is missing on old orders, the step shows without a time. No event table.

## Acceptance Criteria

- [ ] Given an order accepted then ready, When the reader opens it, Then the timeline reads « Payée · Acceptée · Prête » with times, « Remise » muted; the same on the shop's parcel page.
- [ ] Given a pickup order and a delivery order, When ready, Then the step reads « Prête au retrait » and « Prête à être livrée » respectively (fr) and their English keys in `/en`.
- [ ] Given « Suivi de commande sur WhatsApp » on and a verified number, When the shop marks the order ready, Then one `ORDER_READY` outbox row is `SENT` in the reader's language, and its parameters hold no code; Given the preference off, Then the row is `SKIPPED` with its reason and nothing is sent.
- [ ] Given a send failure, When the shop marks ready, Then the transition still succeeds and the row is `FAILED · PROVIDER_ERROR`.
- [ ] Given a cancelled or expired order, When opened, Then the timeline shows its end and no later step.
- [ ] Given both pages at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then they match board Suivi / Suivi-mobile with shadcn components only.

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Human to-do

- [ ] (before: deploy) Meta templates `order_accepted`, `order_ready`, `order_handed_over` in French and English, approved by Meta (with epic 11's templates).

## Result

### Rollback Notes

- Revert the commit; the timeline columns are nullable.
