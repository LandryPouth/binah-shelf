# Tasks — Story 07-08

## Status: planned

## Pre-Implementation

- [ ] Stories 07-04, 07-05 and 07-06 landed on `develop` (check with `ai-flow status`, never a grep of `## Status`); otherwise stop. Note whether 07-07 has landed (its parcel page is then swept too)
- [ ] Read this story's `spec.md` and `plan.md`, boards Vendeur-reglages(-mobile), Livre(-mobile), Checkout, Checkout-mobile, Checkout-recevoir-mobile, and Trello card GkguzaAw
- [ ] Targeted discovery: `rg -n "carrier|PARTNER|SELLER_PARTNER_DELIVERY|livreur|partenaire|courier" apps packages --glob '!**/generated/**'` — every hit is in scope or explained in `## Result`
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing tests first: migration e2e, `district-grid` spec, `handover-choice` spec (two modes), checkout e2e (old mode 400, rest-of-city fee), mail spec, web wording scan
- [ ] Migration and rollback file (plan.md « Technical Notes »); schema; Prisma client regenerated
- [ ] `shops`: DTO and service without carrier, `districtGrid` in `deliveryOptions` / `offerHandovers`; `catalog` seam; `orders`: `handover-choice`, checkout DTO, `orders.service`, `new-order-mail`; OpenAPI regenerated (`heavy pnpm run generate:api`)
- [ ] Web: settings zone list and editor; book page « Recevoir » drawer with the grid; checkout two modes, district combobox first, fee on pick, unserved saved address; order page and list labels; 07-07 parcel page labels if landed; fr + en messages
- [ ] `docs/product/business-rules.md` R1; `docs/ideas.md` « Prix de livraison automatique (plus tard) »

## Validation

- [ ] Commands of `plan.md` green, via `heavy` (one verify at close)
- [ ] Browser at 390 px and 1440 px via `binah-heavy binah-serve` and `cdt`: seller settings « Livraison », book page drawer, checkout delivery (named district, « Autre quartier ») then pickup, in `/fr` and `/en`

## Human to-do

- [ ] (before: deploy) Avant de déployer en production, compter sur la base de production `SELECT count(*) FROM "DeliveryZone" WHERE carrier = 'PARTNER'` et `SELECT count(*) FROM "Order" WHERE mode = 'SELLER_PARTNER_DELIVERY'` : la migration les réécrit en « Livraison » et le nom du coursier partenaire est perdu ; si une boutique réelle en a, la prévenir.

## Result

### Rollback Notes
