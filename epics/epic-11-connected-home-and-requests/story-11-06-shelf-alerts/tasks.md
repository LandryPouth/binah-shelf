# Tasks — Story 11-06

## Status: in-progress

## Pre-Implementation

- [x] Stories 11-01, 11-02 and 11-03 landed on `develop`; otherwise stop
- [x] Read this story's `spec.md` and `plan.md`, boards Favoris, Favoris-mobile

## Implementation

- [x] Failing rules spec and e2e
- [x] Migration with backfill and rollback file; rules; sweep; `shelf/public`; dependency-cruiser
- [x] Shelf row « Prix en baisse »; French and English copy

## Validation

- [ ] Commands of `plan.md` green, via `flock ~/.cache/binah-test-db.lock heavy`
- [ ] `cdt` at 390 px and 1440 px with an existing test account

## Human to-do

- [ ] (before: deploy) Compte WhatsApp Business (Meta) : faire approuver les modèles `shelf_price_drop` et `shelf_back_in_stock`, puis renseigner `WHATSAPP_TEMPLATE_SHELF_PRICE_DROP` et `WHATSAPP_TEMPLATE_SHELF_BACK_IN_STOCK` sur Render. Textes proposés (catégorie Utility, fr ; en à traduire de même) : `shelf_price_drop` « Prix en baisse sur votre étagère : {{1}} passe à {{2}}. Livres en baisse : {{3}}. » ; `shelf_back_in_stock` « {{1}} est de retour en stock chez {{2}} : {{3}}. »
- [ ] (before: deploy) Appliquer la migration `20261214130000_shelf_alerts` en production avec le déploiement (le remplissage lit chaque exemplaire gardé : rapide, mais à faire hors pointe).
- [ ] (later) Supprimer la base de test privée `binah29_test` de ce worktree une fois la story fusionnée, et le stash `1106-schema-prisma-format-noise` (bruit de `prisma format`, rien à garder) : `git stash list` puis `git stash drop` sur cette entrée.

## Result

- API: baselines on `ShelfItem` (migration with backfill and rollback), rules `shelf-alerts.rules.ts` (TDD), the 15-min locked sweep `shelf-alerts.sweep.ts` through the notifications outbox (two kinds, their templates and switches), `POST /v1/shelf/price-drops/seen`, `GET /v1/shelf` items with `priceDropFromXaf`, `shelf/public` (with `summary` for 11-07), boundaries `shelf-boundaries` and `shelf-public-only` with fixtures.
- Web: `ListingCard` `droppedFromXaf` (struck old price, glass overlay on the tile, Badge on the row), `ShelfView` marks drops seen, the board's lead sentence, fr/en messages.
- Targeted tests run green: rules spec (6), `test/shelf-alerts.e2e-spec.ts` (7), `test/migrations/shelf-alerts.e2e-spec.ts` (2), `test/shelf.e2e-spec.ts` (15), notifications/phone-messages specs, `scripts/lint-deps.test.mjs` (21), web `shelf.test.tsx` + `top-loader.test.tsx` (37); API and web typecheck; `lint:deps`, `api-check`, tokens/messages/native checks.
- Browser check at 390 and 1440 px left to the dedicated agent.

### Rollback Notes

Revert the merge, then run `apps/api/prisma/rollbacks/20261214130000_shelf_alerts.down.sql` in one transaction (see `plan.md` → Rollback); proven by `apps/api/test/migrations/shelf-alerts.e2e-spec.ts::rolls back in one transaction, and applies again`.
