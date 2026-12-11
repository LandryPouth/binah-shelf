/**
 * What other API modules may use from `inventory` (boundaries of epic 05): a new copy's opening
 * stock, written in `listings`' creation transaction, and whether a copy's stock history forbids
 * deleting it (story 05-01); the holds of a checkout (story 05-02, for epic 07: `StockHolds`,
 * no HTTP route); where a copy's stock stands for « Mes livres » (`stockState`, story 05-04) and the same
 * conditions in SQL (`STOCK_STATE_SQL`, for a count over `"Listing" l`).
 * Everything else is internal.
 *
 * `StockHolds.reserve` answers `ok: true` (held), `ok: false` with `unavailable` (nothing held, the
 * key may try again), or, for a repeat of a key whose holds are no longer all ACTIVE (expired,
 * released or sold), `ok: false, reason: 'ENDED'` with those holds: nothing is held anew, a new key
 * is a new attempt. `release` past a hold's time answers `EXPIRED` (see `ReserveResult`,
 * `ReleaseResult`, `SaleResult`).
 */
export { openingBalance } from '../opening-balance.js';
export { STOCK_STATE_SQL, stockState, type StockFacts, type StockState, STOCK_STATES } from '../stock-state.js';
export { withStockHistory } from '../stock-history.js';
export { InventoryModule } from '../inventory.module.js';
export {
  HOLD_LINES_MAX,
  StockHolds,
  type Hold,
  type HoldLine,
  type ReleaseResult,
  type ReserveRequest,
  type ReserveResult,
  type SaleResult,
} from '../stock-holds.service.js';
// `StockHoldSweep` is exported for the e2e of story 14-04 only (it builds a second instance on
// another pool); no module calls the scheduler's sweep: it runs on its own every minute.
export { STOCK_HOLD_SWEEP_JOB, STOCK_HOLD_SWEEP_MIN_HOLD_MS, StockHoldSweep } from '../stock-hold-sweep.service.js';
