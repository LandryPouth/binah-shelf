# Tasks — Story 05-04

## Status

in-progress

## Pre-Implementation

- [x] Story 05-02 landed on the epic branch; otherwise stop
- [x] Read boards Vendeur-stock (chips, notes) and Vendeur-vitrine (« Aujourd'hui »)

## Implementation

- [x] Failing e2e: criteria 1, 3, 6
- [x] Migration `lowStockThreshold` and its rollback file; `stock-state` with its spec; summary and threshold routes
- [x] Web: chips with counts, row notes, threshold field, storefront line; OpenAPI regenerated

## Validation

- [x] Commands of `plan.md` green, via `heavy`
- [x] `cdt` at 390 px and 1440 px

## Decisions

- Intensity STRICT (not the epic's STANDARD): the diff adds a migration and a new write route; the flow's rule reads risk from the diff. `harness preflight` ran after the code was written (noted, not skipped).
- One definition per state: `apps/api/src/inventory/stock-state.ts` holds `stockState()` and, beside it, the same conditions as SQL fragments (`STOCK_STATE_SQL`) for the summary's single `count(*) FILTER (WHERE …)`; `stock-alerts.e2e-spec.ts` runs both over a 200-odd case table and requires them equal. Both are exported through `inventory/public` (the e2e may only import the public seam, dependency-cruiser rule `inventory-public-only`).
- `packages/shared` holds the bounds (`STOCK_ALERT_RULES` 0–99, default 1) and the state words (`STOCK_STATES`), checked equal to the API's by `stock-state.spec.ts`. The state function itself is not in `packages/shared`: the browser never computes a state, it reads `stockState` per row (spec edge case), so a copy there would be dead code.
- States: `LOW`, `SOLD_OUT`, `IN_STOCK`, `OFF_SALE` (draft or withdrawn). « Réservé » stays apart (`reservedQuantity > 0`, any status): a copy can be both low and held.
- The chips « Stock bas », « Épuisés », « Réservés » show their counts from `GET /v1/seller/stock/summary`, read in parallel with the list; if that request fails, they count the rows' API states instead (same definitions), so the page never loses its chips. They show always (board), « Retirés » still only when it holds a copy.
- The row note: « Stock bas » replaces « En ligne » for a `LOW` row; « Stock bas » and « Épuisé » use `text-accent-strong` (the token whose value is the board's #1A4F86). The 390 px note keeps « n réservé(s), paiement en cours ».
- « Alerte stock bas à » lives in « Corriger un stock » (side panel and overlay), under the reason and the note, with its own « Enregistrer l'alerte » (shadcn `Input` + `Button`); saved by `PUT …/stock-threshold`, then `router.refresh()`, so the row note and chips follow at once. The panel opens from the row's − / + (05-01's only entry); a staged change left at « n → n » keeps the panel open to set the threshold alone. No separate entry point was added (05-03's history overlay is out of scope).
- The threshold write is one `UPDATE … WHERE id AND storeId RETURNING` inside the approved-shop transaction (`ownApprovedShop` FOR SHARE); it does not touch `updatedAt` (a setting, not a change readers see) and writes no movement. The summary reads through `ownShop`, as « Mes livres » lists.
- Storefront: « Aujourd'hui, N livres sont presque épuisés. » sits under the existing title (« Votre boutique est en ligne. Voir ma page ») in the board's serif, one step smaller, streamed in a `Suspense` with a skeleton; failure shows a quiet line with « Voir mes livres »; `low = 0` renders nothing.
- `listingIdPipe` was duplicated in two inventory controllers; the third use moved it to `inventory/listing-id.pipe.ts` (rule of three).
- Expired holds still count until the sweep (≤ 1 min), as the spec's edge case accepts; the summary does not expire holds itself (a read).

## Review findings

Round 1 — pass (P3 only):

- [x] P3-1 the threshold is reached only through a staged change: kept (the panel's single entry, decided above), and the threshold's toast now says « Le changement de stock n'est pas enregistré. » when a change is still staged, so a staged movement is never left unnoticed.
- [x] P3-2 the refusal was not announced: the help line that carries it is a polite live region (`stock-alerts.test.tsx` checks it).
- [x] P3-3 threshold save alongside a movement save: the field and its button are disabled while the movement saves.
- [~] P3-4 chips and rows from two reads: declined; the spec's edge case asks the chips to read the summary, both use the API's one definition, and only a hold placed or swept between the two parallel reads (milliseconds) can differ for one render. The rows' own states remain the fallback.
- [x] P3-5 the link « 2 livres » lacked context: `aria-label` « Voir 2 livres presque épuisés » (it keeps the visible words).
- [~] P3-6 the state function is not in `packages/shared`: kept, see Decisions (the browser never computes a state); for the human to accept.
- [x] P3-7 the plan's commands unticked: ticked once `ai-flow verify` is green.

## Human to-do

## Result

- Migration `20261207120000_low_stock_threshold` (`Listing.lowStockThreshold INT NOT NULL DEFAULT 1`, CHECK `Listing_lowStockThreshold_range` 0–99, added NOT VALID then validated) and `prisma/rollbacks/20261207120000_low_stock_threshold.down.sql`; schema comment.
- API (`apps/api/src/inventory/`): `stock-state.ts` (+ spec), `stock-alerts.{controller,service,dto}.ts` — `GET /v1/seller/stock/summary` → `{ low, soldOut, reserved }`, `PUT /v1/seller/listings/{id}/stock-threshold` `{ threshold }` → `{ listingId, lowStockThreshold, stockState }`; `listing-id.pipe.ts`; `inventory.module.ts`, `public/index.ts`. `listings/my-listings.service.ts` and `seller-listings.dto.ts`: each row of « Mes livres » carries `lowStockThreshold` and `stockState` (through `inventory/public`). OpenAPI and client regenerated (`StockState`, `StockSummary`, `StockThresholdResult` exported).
- Shared: `STOCK_ALERT_RULES`, `STOCK_STATES` in `packages/shared/src/stock.ts`.
- Web: `lib/my-books.ts` (filters `stock-bas`, `epuises`, `reserves`, counts from the summary), `lib/seller-stock.ts` (`readThreshold`, `saveThreshold`), `lib/seller-stock-server.ts` (`getStockSummary`), `components/seller/book-row.tsx` (note), `my-books.tsx`, `stock-correction.tsx` (`ThresholdField`), `stock-today.tsx`, `components/storefront/storefront-editor.tsx` (`today` slot), `app/(seller)/seller/page.tsx`, `app/(seller)/seller/books/page.tsx`, `lib/client-messages.ts` (`stockAlerts` for « Mes livres »), `fr.json` (`stockAlerts`, the three filters).
- Tests: `apps/api/test/stock-alerts.e2e-spec.ts` (criteria 1, 3, 6 and the SQL/TS table), `apps/api/test/migrations/low-stock-threshold.e2e-spec.ts`, `apps/api/src/inventory/stock-state.spec.ts` (criterion 2, shared bounds), `apps/web/__tests__/stock-alerts.test.tsx` (criteria 4, 5, 6 UI); fixtures of `my-books`, `stock-correction`, `stock-history` tests carry the two new fields (threshold 0 so their rows keep their meaning); `my-books.test.tsx` expects the board's six chips; `client-messages.test.ts` the new namespace.
- Red→green: the SQL « low » condition loosened to `lowStockThreshold >= 0` → « the summary’s SQL and stockState agree » red; restored green.
- Browser (`cdt`, API 8504 / web 3504 inside one `heavy bash`, dev database `binah_e0504`, a dev seller « Brice Mballa » with shop « Page 237 » and six copies written by SQL, « Contes et légendes du Cameroun » held 2/2 with `stock:hold`): `/seller` at 1440 showed « Aujourd'hui, 2 livres sont presque épuisés. », its link landed on `/seller/books?filtre=stock-bas` with chips « Tout · 6 / Stock bas · 2 / Épuisés · 1 / Réservés · 1 / Occasion · 2 / Brouillons · 1 », two rows noted « Stock bas » in rgb(26, 79, 134). « + » on Munyal (3) opened the panel, « Alerte stock bas à » 1 → 3, « Enregistrer l'alerte » → toast « … : alerte à 3 en stock. », Munyal's note became « Stock bas », the chip « Stock bas · 3 », the staged 3 → 4 still unsaved (no movement). At 390: the filtered list showed three rows (« Stock bas · Neuf · 5 500 F · 2 réservés, paiement en cours » on the held one), the drawer « Corriger un stock » holds the field, `/seller` read « 3 livres ». Console: only the known hydration notice from the Grammarly extension's `<body>` attributes (as 03-04, 04-03, 04-05). Servers stopped, tab closed.

- Verify after the review fixes (`timeout 2400 heavy ai-flow verify --story …`, HEAD 3aa2d9d): passed, 4 commands (typecheck, test, lint, lint:deps); `Coverage: evidence` (7 test files strengthened, no coverage report); scan: no finding.
- Review round 1 (fresh independent reviewer, STRICT depth on the whole diff): verdict pass, no P1/P2, seven P3; fixes below, verified by the targeted web tests (`stock-alerts`, `stock-correction`: 19 passed). The browser was not re-run for these copy/a11y-only changes.

### Rollback Notes

- Revert the story's commits, then on a database that ran the migration: `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f apps/api/prisma/rollbacks/20261207120000_low_stock_threshold.down.sql` (drops the CHECK and the column, forgets the migration; thresholds are lost, stock, holds and movements untouched), then `pnpm run generate:api`.
- Files: the API, shared and web files listed above; `inventory.module.ts` (one controller, one provider); `fr.json` (`stockAlerts`, three `myBooks.filters` keys).
