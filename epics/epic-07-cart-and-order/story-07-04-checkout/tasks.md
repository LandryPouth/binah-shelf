# Tasks — Story 07-04

## Status: in-progress

## Pre-Implementation

- [x] Stories 07-01 and 07-03 landed on `develop` (982dd6c); otherwise stop
- [x] Read this story's `spec.md` and `plan.md`, boards Checkout, Checkout-mobile, Checkout-recevoir-mobile
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing spec `handover-choice.spec.ts`; failing e2e: amounts, snapshot, stale choice, addresses, ownership, pause
- [x] Migration and rollback file; `GET /v1/checkout`; `POST /v1/orders` with the choice; saved addresses and their deletion hook; OpenAPI regenerated
- [x] `/checkout` at both widths (modes, address or pickup slot, summary, glass bar); `/cart` → `/checkout`; the order page shows the handover; private matcher; French copy

## Validation

- [x] Commands of `plan.md` green, via `heavy` (verify 2026-12-11T18-46-58-585Z, after review round 1)
- [x] Browser at 390 px and 1440 px, delivery then pickup, with an existing test account (Playwright headless: `cdt` is down)

## Human to-do

- [ ] (before: deploy) Deploy 07-04 together with (or right after) 07-03: it is 07-04 that makes `POST /v1/orders` refuse a paused shop (`SHOP_PAUSED`); the 07-03 line « pas de prod entre 07-03 et 07-04 » closes once both are deployed.

## Result

### Browser check (criterion 8)

Playwright headless (the `cdt` daemon does not answer), `test.reader@binah.local`, a copy of L’Escale (zones Bastos/Nlongkak/Etoa-Meki 1 000 F own deliverer, « Reste de Yaoundé » 2 000 F partner, pickup hours), API and web started and stopped inside one `heavy` run (web on webpack: turbopack failed twice to fetch Google Fonts here).
- 1440 px, delivery: steps « Panier ✓ · Remise & paiement · Confirmation », « 01 Comment recevoir vos livres ? » with the three modes and their fees (1 000 F, 2 000 F, Gratuit), « 02 Où vous livrer ? » (name, phone, district chips, address, landmark), summary column Livres 6 000 F + Livraison 1 000 F = 7 000 F, « Payer 7 000 F ». No « Payer avec », no horizontal scroll, no native control.
- 1440 px, pickup: step 02 becomes « Quand passez-vous ? » with the shop's address and the next half-days; fee « Gratuit », total 6 000 F. « Payer » led to `/orders/BNH-1112-0005`: « Commande créée · paiement à venir », Retrait à la boutique · Gratuit, the slot and the shop's address.
- 390 px: `TapRow`s « Recevoir » and « Adresse », the « Recevoir » sheet (`Overlay`) with the three modes and « Valider »; after choosing « Retrait à la boutique » the rows read « Retrait à la boutique · Gratuit » and « Quand · Aujourd’hui 11 déc. · 17 h 15 – 19 h », total 6 000 F in the glass bar.

### Rollback Notes

Revert the merge of 07-04, then run `apps/api/prisma/rollbacks/20261211150000_checkout.down.sql` with `psql -1` (runbook in the file). It drops `DeliveryAddress` and the order's snapshot columns and forgets the migration. While an order holds a snapshot it stops, unless the operator confirms the loss in the same transaction (`SET LOCAL binah.confirm_checkout_loss = 'yes'`). Tested on a scratch database by `apps/api/test/migrations/checkout.e2e-spec.ts`. Lost: saved addresses, and the recipient, address and slot of every order placed at the checkout. Copies, holds, carts and the orders themselves stay.
