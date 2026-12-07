# Tasks — Story 05-02

## Status

in-progress

## Pre-Implementation

- [x] Story 05-01 landed on the epic branch; otherwise stop
- [x] Scout: every reader of `quantity` (see `plan.md`), each marked available or on hand
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing e2e: criteria 1–7, 10
- [x] Migration (`reservedQuantity` and its CHECK, `StockReservation`, `heldDelta`, `reservationId`) and its rollback file
- [x] `reserve`, `release`, `convertToSale`, touch-time expiry, the sweep job, the `STOCK_RESERVED` guard, `stock:hold`
- [x] Seam on available stock; 04-06's list gains `reservedQuantity`; « Réservé » column; OpenAPI regenerated

## Validation

- [x] Commands of `plan.md` green, via `heavy`; the search p95 test under `CI=true`
- [x] `cdt` at 390 px and 1440 px with `stock:hold`, seller then reader

## Decisions

- Scout (every reader of `quantity` in `apps/api/src`, `apps/web`): switched to available (`quantity − reservedQuantity`) — `IN_STOCK` and every fragment of `catalog/in-stock-copies.ts` (`shopsInStock`, `stockPerShop` sums, `bookOffers.quantity` kept under its name so the book page DTO keeps its shape, « Dernier exemplaire » reads it), and `hasStock` (its TypeScript twin, so the seller's state « Épuisé » follows the reader's). Left on hand on purpose: « Mes livres »' stock cell and stepper (`MyListing.quantity`), the correction's conditional update (`expectedQuantity` is on hand), `opening-balance.ts`, the listing editor's read-only quantity, creation's opening quantity, movements' `quantityAfter`. `search.service.ts`, `book-cards.ts`, home and shelf read no quantity column: they go through `IN_STOCK`.
- `inventory/public` exports a Nest provider `StockHolds` (`reserve`, `release`, `convertToSale`, `expireOverdue`), not free functions: epic 07 injects it (`InventoryModule` exports it). Its constructor takes any Prisma client (`@Inject(PrismaService)` typed `PrismaClient`), so the race test gives each of the 20 callers its own connection (`PrismaPg` `max: 1`).
- Lock order everywhere: a holder key's advisory lock (`reserve` only, `pg_advisory_xact_lock(hashtext(holderRef), hashtext(key))`), then the copies (`SELECT … ORDER BY id FOR UPDATE`), then their holds. The sweep and `release` lock the copy before touching a hold; a seller's correction now locks its copy (`SELECT … FOR UPDATE`, own shop) before expiring its overdue holds and updating. The 05-01 race test's lock-wait detector now also recognises that `SELECT … FOR UPDATE` of "Listing" (the correction waits there instead of in its `UPDATE`).
- Idempotency: unique `(holderRef, idempotencyKey, listingId)` (one call writes one row per line) plus the key's advisory lock, so a repeat — even concurrent, even with other lines — answers the set first made (with its holds' current status), never a second set. A first call answered `unavailable` wrote nothing, so the same key may try again. Read after the copies are locked, so a repeat waiting behind the first sees its set rather than « unavailable ».
- A call answered `unavailable` still commits the expiry of the copies' overdue holds (they were over anyway); « nothing written » is about holds.
- `release` of an ACTIVE hold past its time is `RELEASED` (the caller gave it back first); of an expired one `{ ok: true, status: 'EXPIRED' }`; of a sold one `{ ok: false, reason: 'CONVERTED' }`. Unknown or non-uuid ids answer `NOT_FOUND`. A caller's malformed `reserve` (no lines, a copy twice, quantity outside 1–999, more than 50 lines, references outside 1–100 characters) throws `RangeError`: there is no user input on this internal API.
- Movements of holds: `delta` 0 and `heldDelta` ±n, `quantityAfter` the on-hand count, `actorId` always null (the system): no buyer is ever recorded on a hold, release or sale line, and `holderRef` is the caller's opaque reference (a checkout id, never a user id), so nothing of the buyer can reach the seller's history, `createdAt` the `now` passed in (the tests move the clock). The expiry's release line and the next hold at the same instant share one timestamp: a history sorted by time alone may show them in either order (see points of doubt).
- `convertToSale` writes `Listing.updatedAt` (on hand moved); holds, releases and expiries do not (no edit of the copy).
- `STOCK_HOLD_MINUTES`: whole minutes 1–60, default 15; anything else stops the API at start (`StockHolds` reads it when built). Documented in `.env.example`.
- 409 `STOCK_RESERVED` carries `details.reservedQuantity`; the web panel says « n exemplaire(s) réservé(s) par un paiement en cours. » from it (`stockHolds.errors.reserved`), drops the staged change and reads the page again (the « Réservé » cell may have changed).
- The seller's state follows `hasStock`: a copy fully held reads « Épuisé » in « Mes livres » too, with « 1 · paiement en cours » in « Réservé » (the plan made `hasStock` the twin of `IN_STOCK`).
- « Réservé » cell: `text-[13px] text-muted` as the board's `.c-res`, shown from 1101 px only (the price's breakpoint, the board's `@media (max-width:1100px)`), « — » when nothing is held, named for a screen reader (« Réservé : 1 exemplaire, paiement en cours » / « Réservé : aucun »). No countdown (spec UX).
- `stock:hold` dev script also takes `--release <reservationId>` so the browser check can give a hold back; refused under `NODE_ENV=production` before any client is built.
- Proofs of criterion 6 live in `stock-holds.e2e-spec.ts::a fully held copy reads sold out…` (search, book page offers, storefront count, seller list), not in `books.e2e-spec.ts` / `search.e2e-spec.ts` as the plan's table named: the same fixtures and holds serve every reader path in one place.
- Under 1100 px, where « Réservé » is hidden (spec, board), the held count joins the row's note as the price does (« Épuisé · Comme neuf · 4 200 F · 1 réservé, paiement en cours », `stockHolds.heldShort`): criterion 8 asks the seller to read it at 390 px too, and the mobile board has no place for it. The page's client messages gain `stockHolds` (`lib/client-messages.ts`, the panel's refusal toast).
- `test/migrations/no-reference-moderation.e2e-spec.ts` runs today's catalogue fragments on its scratch database: it now applies the migrations after the one it tests too (the fragments read `reservedQuantity`).
- Migration test `apps/api/test/migrations/stock-holds.e2e-spec.ts`: CHECKs, rollback refused with an ACTIVE hold, then reversed and re-applied (scratch database `<test db>_holds_migration_test`, the 05-01 pattern).

## Human to-do

## Result

Implemented in STRICT mode on branch `story-05-02-reserve-15-minutes` (from develop 83144bb).

- Migration `20261207100000_stock_holds`: `Listing.reservedQuantity` (CHECK `Listing_reserved_within_stock`: 0 ≤ held ≤ on hand), enum `StockReservationStatus`, table `StockReservation` (CHECKs quantity 1–999, references 1–100 characters, `endedAt` set exactly when not ACTIVE, expiry after creation; unique `(holderRef, idempotencyKey, listingId)`; partial indexes on ACTIVE by `expiresAt` and by `listingId`), `StockMovement.heldDelta` and `reservationId` (FK cascade, index, CHECK `StockMovement_held_shape`). Rollback `prisma/rollbacks/20261207100000_stock_holds.down.sql`, refused while a hold is ACTIVE.
- `apps/api/src/inventory`: `stock-holds.service.ts` (`StockHolds`: `reserve`, `release`, `convertToSale`, `expireOverdue`; `expireOverdueHolds` shared with the correction), `stock-hold-sweep.service.ts` (`@Cron` every minute, `STOCK_HOLD_SWEEP_JOB`), `stock-holds.config.ts` (`STOCK_HOLD_MINUTES`), `scripts/stock-hold.ts` (`pnpm --filter api run stock:hold -- <listingId> [quantity] [minutes]` / `--release <id>`); exported by `inventory/public`, provided and exported by `InventoryModule`. No HTTP route.
- Correction (05-01): copy locked, overdue holds expired, then `AND quantity + delta >= reservedQuantity`; a miss with the expected quantity and the bounds kept is 409 `STOCK_RESERVED` « n exemplaire(s) réservé(s) par un paiement en cours. » with `details.reservedQuantity`, otherwise `STOCK_CHANGED`.
- Seam: `catalog/in-stock-copies.ts` `AVAILABLE = quantity − reservedQuantity`, in `IN_STOCK`, the shop sums and the book page's offer quantity; `hasStock` its twin (seller's « Épuisé »).
- « Mes livres »: `MyListing.reservedQuantity`; « Réservé » column from 1101 px (« 1 · paiement en cours » / « — »), the held count in the row note below; the correction panel's `STOCK_RESERVED` toast. `fr.json` key `stockHolds`. OpenAPI regenerated.

Tests: `apps/api/test/stock-holds.e2e-spec.ts` (criteria 1–7: the 20-way race on 20 separate connections, all-or-nothing and the non-public lines, opposite-order carts without deadlock, idempotency sequential and concurrent, expiry by the next hold and by the sweep (released once), convert once and concurrent, expired/released/unknown not sold, readers' search / book page / storefront / seller list, the correction guard and its plural; the counter equals the sum of ACTIVE holds after each scenario), `apps/api/test/migrations/stock-holds.e2e-spec.ts` (CHECKs, rollback refused then reversed, re-applied), `apps/api/src/inventory/stock-holds.spec.ts` (expiry arithmetic, `STOCK_HOLD_MINUTES`, request checks and lock order), `apps/api/src/inventory/scripts/stock-hold.spec.ts` (criterion 10), `apps/api/src/listings/listing-status.spec.ts` (fully held = sold out), `apps/web/__tests__/my-books.test.tsx::the reserved column…`, `apps/web/__tests__/stock-correction.test.tsx::a correction below the copies a checkout holds…`, `apps/web/__tests__/client-messages.test.ts`.

Red → green (behaviour broken, guarding test red, restored, green): `FOR UPDATE` removed from the copies' lock → « twenty buyers » red (`Copy … lost its stock under its lock`); holding the lines that fit → « holds nothing » red; `reserve` without touch-time expiry → « overdue hold » red (`expected { ok: false } to match { ok: true }`); a CONVERTED hold sold again → « a sale is counted once » red; an EXPIRED hold sold → same test red; no key lookup → « the same key holds once » red; `IN_STOCK` back on `quantity > 0` → « a fully held copy reads sold out » red (`expected 1 to be 0`); correction without the held guard → « below the held count » red (`expected 409, got 500`, the CHECK); production guard removed → « refused in production » red; « Réservé » cell always « — » → web « the reserved column » red. Each restored, green.

Search budget (criterion 9): `CI=true` `test/search.e2e-spec.ts` with `test/stock-holds.e2e-spec.ts` on a fresh, never-analysed database (`binah_e0502_fresh_test`), 48 / 48 green; p95 (ms) with words: five letters 25, one or two letters 41, six words 19, three or four letters 27, suggest 45 / 24, filtered broad 65, seller editions 25 / 18; no words: rayon alone 116, rayon newest 87, city price-desc 126 (budgets 100 / 150).

Browser (`cdt`, own database `binah_e0502`, API 4202, web 3202, host e0502.localhost, a test seller made owner of seed shop Feuillets): `stock:hold` on « Temps de chien » (1 on hand) → 1440 px « Mes livres »: « Réservé » column « 1 · paiement en cours », note « Épuisé », other rows « — »; 390 px: column hidden, note « Épuisé · Comme neuf · 4 200 F · 1 réservé, paiement en cours »; − then « Vendu en boutique » → toast « 1 exemplaire réservé par un paiement en cours. », stock still 1 (409, no movement). Reader at 390 and 1440: book page « Plus aucune boutique ne l'a pour l'instant. », search « Aucun livre en stock pour « temps de chien » ». `stock:hold -- --release` → search « 1 livre dans 1 boutique », book page Feuillets « Dernier exemplaire », seller row « En ligne », « — ». A 1-minute hold was expired by the running sweep at the next minute (`[StockHoldSweep] Stock holds expired: 1`). `NODE_ENV=production stock:hold` refused, nothing held. No console error but the expected 409. Servers stopped after.

### Rollback Notes

- Code: revert the merge (inventory holds, sweep, script, correction guard, seam, « Réservé », messages, generated OpenAPI files).
- Data: release every ACTIVE hold first (`stock:hold -- --release <id>`, none outside development before epic 07), then `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f apps/api/prisma/rollbacks/20261207100000_stock_holds.down.sql`. It refuses while a hold is ACTIVE; it deletes every hold and the hold/sale lines of the history (lossy), keeps on-hand quantities (a sale already lowered them), drops the columns, and deletes its `_prisma_migrations` row so a later deploy re-applies it. The seam then reads `quantity > 0` again (code revert).
- Config: `STOCK_HOLD_MINUTES` (optional) can stay or go.
