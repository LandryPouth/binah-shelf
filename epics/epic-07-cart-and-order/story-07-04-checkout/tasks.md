# Tasks — Story 07-04

## Status: done

## Pre-Implementation

- [x] Stories 07-01 and 07-03 landed on `develop` (982dd6c); otherwise stop
- [x] Read this story's `spec.md` and `plan.md`, boards Checkout, Checkout-mobile, Checkout-recevoir-mobile
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing spec `handover-choice.spec.ts`; failing e2e: amounts, snapshot, stale choice, addresses, ownership, pause
- [x] Migration and rollback file; `GET /v1/checkout`; `POST /v1/orders` with the choice; saved addresses and their deletion hook; OpenAPI regenerated
- [x] `/checkout` at both widths (modes, address or pickup slot, summary, glass bar); `/cart` → `/checkout`; the order page shows the handover; private matcher; French copy

## Validation

- [x] Commands of `plan.md` green, via `heavy` (verify 2026-12-11T18-46-58-585Z after review round 1; 2026-12-12T00-39-31-931Z after review round 2 and the develop merges with 07-02, 12-01 and 14-04)
- [x] Browser at 390 px and 1440 px, delivery then pickup, with an existing test account (Playwright headless while `cdt` was down; `cdt` again after review round 2)

## Human to-do

- [x] (before: deploy) Deploy 07-04 together with (or right after) 07-03: it is 07-04 that makes `POST /v1/orders` refuse a paused shop (`SHOP_PAUSED`); the 07-03 line « pas de prod entre 07-03 et 07-04 » closes once both are deployed. — obsolete (30/12/2026) : 07-03 et 07-04 sont toutes deux dans `develop` : une publication les emporte ensemble.

## Result

### Browser check (criterion 8)

Playwright headless (the `cdt` daemon does not answer), `test.reader@binah.local`, a copy of L’Escale (zones Bastos/Nlongkak/Etoa-Meki 1 000 F own deliverer, « Reste de Yaoundé » 2 000 F partner, pickup hours), API and web started and stopped inside one `heavy` run (web on webpack: turbopack failed twice to fetch Google Fonts here).
- 1440 px, delivery: steps « Panier ✓ · Remise & paiement · Confirmation », « 01 Comment recevoir vos livres ? » with the three modes and their fees (1 000 F, 2 000 F, Gratuit), « 02 Où vous livrer ? » (name, phone, district chips, address, landmark), summary column Livres 6 000 F + Livraison 1 000 F = 7 000 F, « Payer 7 000 F ». No « Payer avec », no horizontal scroll, no native control.
- 1440 px, pickup: step 02 becomes « Quand passez-vous ? » with the shop's address and the next half-days; fee « Gratuit », total 6 000 F. « Payer » led to `/orders/BNH-1112-0005`: « Commande créée · paiement à venir », Retrait à la boutique · Gratuit, the slot and the shop's address.
- 390 px: `TapRow`s « Recevoir » and « Adresse », the « Recevoir » sheet (`Overlay`) with the three modes and « Valider »; after choosing « Retrait à la boutique » the rows read « Retrait à la boutique · Gratuit » and « Quand · Aujourd’hui 11 déc. · 17 h 15 – 19 h », total 6 000 F in the glass bar.
- After review round 2 and the merge of develop (14-04), with `cdt` in an isolated context (desktop Chrome, a new page closed at the end), servers started and stopped inside the heavy slot, `test.reader@binah.local`, a copy of L’Escale:
  - `/checkout` redirects to `/fr/checkout`; the page loads with « Votre commande chez L’Escale », the three modes, step 02 and the summary (6 000 F + 1 000 F = 7 000 F, « Payer 7 000 F »). At 1440 px, no horizontal overflow, summary `sticky`.
  - 390 px, delivery: rows « Recevoir » and « Adresse », no horizontal overflow. A new address (Bastos, Rue 1.234) through the « Adresse » sheet, then « Payer » led to `/fr/orders/BNH-1212-0006` with the zone and the address in the summary.
  - 390 px, delivery with a saved address: back on `/fr/checkout`, the « Adresse » row is prefilled « Bastos, Rue 1.234 · Lecteur Test » and the sheet lists « Vos adresses » with « Maison · Bastos Rue 1.234, Portail bleu · +237 6 90 00 00 01 » checked.
  - No console error at any step. Cart emptied afterwards.

### Rollback Notes

Revert the merge of 07-04, then run `apps/api/prisma/rollbacks/20261211150000_checkout.down.sql` with `psql -1` (runbook in the file). It drops `DeliveryAddress` and the order's snapshot columns and forgets the migration. While an order holds a snapshot it stops, unless the operator confirms the loss in the same transaction (`SET LOCAL binah.confirm_checkout_loss = 'yes'`). Tested on a scratch database by `apps/api/test/migrations/checkout.e2e-spec.ts`. Lost: saved addresses, and the recipient, address and slot of every order placed at the checkout. Copies, holds, carts and the orders themselves stay.
