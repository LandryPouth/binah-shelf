# Tasks — Story 11-06

## Status: done

## Pre-Implementation

- [x] Stories 11-01, 11-02 and 11-03 landed on `develop`; otherwise stop
- [x] Read this story's `spec.md` and `plan.md`, boards Favoris, Favoris-mobile

## Implementation

- [x] Failing rules spec and e2e
- [x] Migration with backfill and rollback file; rules; sweep; `shelf/public`; dependency-cruiser
- [x] Shelf row « Prix en baisse »; French and English copy

## Validation

- [x] Commands of `plan.md` green, via `binah-heavy ai-flow verify`
- [x] `cdt` at 390 px and 1440 px with an existing test account

## Human to-do

- [ ] (before: deploy) Compte WhatsApp Business (Meta) : faire approuver les modèles `shelf_price_drop` et `shelf_back_in_stock`, puis renseigner `WHATSAPP_TEMPLATE_SHELF_PRICE_DROP` et `WHATSAPP_TEMPLATE_SHELF_BACK_IN_STOCK` sur Render. Textes proposés (catégorie Utility, fr ; en à traduire de même) : `shelf_price_drop` « Prix en baisse sur votre étagère : {{1}} passe à {{2}}. Livres en baisse : {{3}}. » ; `shelf_back_in_stock` « {{1}} est de retour en stock chez {{2}} : {{3}}. »
- [ ] (before: deploy) Appliquer la migration `20261214130000_shelf_alerts` en production avec le déploiement (compatible avec le code en place : aucun ordre imposé entre migration et code ; le remplissage lit chaque exemplaire gardé, rapide, mais à faire hors pointe).
- [ ] (later) Supprimer la base de test privée `binah29_test` de ce worktree une fois la story fusionnée, et le stash `1106-schema-prisma-format-noise` (bruit de `prisma format`, rien à garder) : `git stash list` puis `git stash drop` sur cette entrée.

## Test Exemption

- `apps/web/__tests__/shelf.test.tsx` (story 06-06's « kept copies, sold-out dimmed, no alerts sentence »): the assertions that the shelf's lead sentence stops at « Les livres que vous gardez de côté. » and mentions no alert are inverted, not weakened. 06-06 left the board's alerts sentence out because the alerts did not exist; this story builds them, so the test now asserts the board's full sentence (see `plan.md` Decisions, « The shelf's lead sentence »).

## Result

- API: baselines on `ShelfItem` (migration with backfill and rollback), rules `shelf-alerts.rules.ts` (TDD), the 15-min locked sweep `shelf-alerts.sweep.ts` through the notifications outbox (two kinds, their templates and switches), `POST /v1/shelf/price-drops/seen`, `GET /v1/shelf` items with `priceDropFromXaf`, `shelf/public` (with `summary` for 11-07), boundaries `shelf-boundaries` and `shelf-public-only` with fixtures.
- Web: `ListingCard` `droppedFromXaf` (struck old price, glass overlay on the tile, Badge on the row), `ShelfView` marks drops seen, the board's lead sentence, fr/en messages.
- Targeted tests run green: rules spec (6), `test/shelf-alerts.e2e-spec.ts` (7), `test/migrations/shelf-alerts.e2e-spec.ts` (2), `test/shelf.e2e-spec.ts` (15), notifications/phone-messages specs, `scripts/lint-deps.test.mjs` (21), web `shelf.test.tsx` + `top-loader.test.tsx` (37); API and web typecheck; `lint:deps`, `api-check`, tokens/messages/native checks.
- Browser check (criterion 6), `cdt`, one tab, signed in as the existing `test.reader` (scratch password in the throwaway copy `binah1106_browser` only), servers through `binah-heavy binah-serve` on that copy carrying this branch's migration; three kept copies: one dropped 9 000 → 7 500 F (unseen), one sold out, one plain.
  - `/fr/shelf` 1440 px: tile tag « Prix en baisse · −1 500 F » over the cover, « 7 500 F » then « 9 000 F » struck (« au lieu de 9 000 F » for screen readers), sold-out tile « Plus en stock »; lead sentence with the alerts; no sideways scroll. The visit marks the drop seen (`POST /v1/shelf/price-drops/seen` 204, `priceDropSeenAt` set); removing a kept copy with its heart (keyboard and click) refreshes the page and the drop stays shown (round 2 fix).
  - `/fr/shelf` 390 px: phone row « 7 500 F » over « 9 000 F » struck, chip « Prix en baisse », « Plus en stock » chip on the sold-out row; no sideways scroll.
  - `/en/shelf` 390 and 1440 px: « Price drop » chip / « Price drop · −1,500 FCFA » tag, « 7,500 FCFA » with « 9,000 FCFA » struck (« instead of 9,000 FCFA »), « Out of stock »; lead « We let you know when a price drops or a book is back in stock. »; no sideways scroll. A second visit no longer shows the drop (seen once), as planned.
  - Found and fixed: on a drawn cover, the tile tag overlapped the cover's author line (« DJAÏLI AMADOU AMAL » showed through the glass, the line being `relative z-1`). The tags now sit at `z-10` and a drawn cover under a tag leaves out its author line (named right under the cover); tests in `listing-card-cover.test.tsx` (red without the fix). Rechecked: clean tag at 1440 px fr and en.
  - Not this story: the native page scrollbar at 1440 px is develop's state (story 16-04).
- Verify after review round 1, on the private `binah29_test`: the first run (`2026-12-14T10-07-11-455Z-verify.json`) failed on one web test outside this story (`storefront.test.tsx` « a 2xx answer that is not JSON fails cleanly », a `findByRole` timeout under two suites' load; 3/3 green alone); the second passed: typecheck, test (905 s), lint, lint:deps (`2026-12-14T10-38-10-254Z-verify.json`).
- Verify: the first run (`.coding-flow/runs/2026-12-14T09-05-55-736Z-verify.json`) hit the 1200 s limit on `pnpm run test` with no failing test; the limit went to 1800 s (`chore(flow)`, as on develop's chore PR), and the second run passed: typecheck, test (1 123 s), lint, lint:deps (`2026-12-14T09-29-06-112Z-verify.json`). Coverage: evidence only (no lcov emitted).
- Review round 1 fixed: compatible migration (nullable baselines, set silently by the sweep), weekly cap read from the outbox, keyset paging, per-reader failure isolated, back-cheaper is one message, highest unseen struck price, only shown drops marked seen (`{ listingIds }`), render-time checks. Targeted tests green on `binah29_test` (migration replayed through its rollback): rules + notifications unit (27), `test/shelf-alerts.e2e-spec.ts` + `test/migrations/shelf-alerts.e2e-spec.ts` + `test/shelf.e2e-spec.ts` (27), notifications e2e (32), web `shelf.test.tsx` (30); API and web typecheck; `generate:api`.

- Verify after review round 2 and the browser check, on `binah29_test`: typecheck, test (1 214 s), lint, lint:deps green (`2026-12-14T12-11-52-336Z-verify.json`).

### Rollback Notes

Run `apps/api/prisma/rollbacks/20261214130000_shelf_alerts.down.sql` in one transaction right before the reverted code starts, as the reverted release's pre-deploy step, never after it is up (see `plan.md` → Rollback); proven by `apps/api/test/migrations/shelf-alerts.e2e-spec.ts::rolls back in one transaction, and applies again`.
