# Story 10-06 — Le taux de commission

> **Absorbed by epic 08 (14/12/2026): « Réglages » is story 08-12, the rate on the order 08-03.** Kept as the record of the owner's decision of 11/12 on the commission rate, reused by 08-12.

## User Value

Rule A1 says the commission rate is « réglable dans l'admin ». Until now it is the env value `COMMISSION_RATE_BPS` of story 07-06, which only a redeploy changes. The owner sets it on the guichet with a reason, sees its history, and knows that it applies to orders paid from then on. Orders already paid keep their rate (rule A2).

**Must land first:** epic 07's story 07-06 (`Order.commissionRateBps`, `markPaid`, `COMMISSION_RATE_BPS`) and story 10-01 (admin tabs).

## Requirements

- Migration `CommissionRateChange` (append-only): `id`, `rateBps` (CHECK 0–3 000, a multiple of 50), `reason` (5–300), `actorId`, `createdAt`.
- `orders/public` exports:
  - `currentCommissionRate(tx)`: the newest change, or `COMMISSION_RATE_BPS` when none exists;
  - `changeCommissionRate(tx, adminId, rateBps, reason)`: inserts a row and the journal line `COMMISSION_RATE_CHANGED` (`before`/`after` bps) in one transaction. The same rate as the current one answers 409 `RATE_UNCHANGED`.
  - `markPaid` (07-06) reads `currentCommissionRate(tx)` inside its own transaction, instead of the env value.
- Admin routes in `admin` (`@Roles('ADMIN')`):
  - `GET /v1/admin/settings/commission` → the current rate, its source (`setting` / `default`), and the last 20 changes (rate, reason, « Vous », date);
  - `PUT /v1/admin/settings/commission` `{ rateBps, reason }`.
- Guichet tab « Réglages » (`/admin/settings`):
  - « Commission sur les livres »: the current rate « 10 % », the line « Appliqué aux commandes payées à partir du changement. Jamais sur la livraison. »;
  - « Modifier » opens an `AlertOverlay` with a percent field (shadcn `Input`, steps of 0.5), the reason, and the confirmation « Passer de 10 % à 8 % pour les prochaines commandes payées ? »;
  - below, the history as rows.
- `AUDIT_KINDS` gains `COMMISSION_RATE_CHANGED` under `settings`.

Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 10): decision 8 confirmed: one rate for every shop, 0–30 % in steps of 0.5 %, reason required, history kept, applies to orders paid after the change.

### Update 13/12/2026 — parked, depends on payment

This story changes the rate `markPaid` copies on an order (rule A2). Until epic 08 (payment, planned on Monday 15/12/2026 with the payment provider), no order is paid for real and `markPaid` is a dev script, so the rate has no effect on anyone. Assumption (owner absent 13/12): it moves into epic 08's plan on Monday — the rate has no effect before real payment. **Parked** here; the rest of epic 10 does not wait for it. Its texts follow the same fr/en rule as the epic.

## Acceptance Criteria

- [ ] Given no change saved and `COMMISSION_RATE_BPS` 1 000, when the owner opens « Réglages », then he reads « 10 % » marked as the default.
- [ ] Given the owner sets 8 % with « tarif pilote », when an order is then marked paid, then it carries `commissionRateBps` 800. An order paid before keeps 1 000. One `COMMISSION_RATE_CHANGED` line holds 1 000 → 800 and the reason.
- [ ] Given a rate of 30.5 %, 7.3 %, a reason of 4 characters, or the current rate again, when saved, then 400 or 409 and nothing changes.
- [ ] Given a rate change and `markPaid` at the same moment, when both run, then the order carries either the old or the new rate, never a mix, and the change's row and journal line both exist.
- [ ] Given a reader or a seller, when they call the commission routes, then 403.
- [ ] Given « Réglages » at 390 px and 1440 px, when rendered, then the rate, the drawer (phone) or dialog (desktop) and the history rows follow the guichet's layout.

## Edge Cases

- `COMMISSION_RATE_BPS` invalid at start is still refused (07-06), even when a change exists.
- The rate shown on the seller side (07-07's money block, board Vendeur-commande) reads the order's own rate, never the current one.

## UX

Board: Admin-guichet (bar « Réglages » added to the board's tabs, rows). AlertOverlay, Input, Textarea, Toast from `packages/ui`. No card. Percent formatted in French (« 8,5 % »).

## Out of Scope

A rate per shop or per period, a scheduled change, commission amounts and ledger entries (epic 08), the other settings of the dossier (hold minutes, accept hours stay env values).
