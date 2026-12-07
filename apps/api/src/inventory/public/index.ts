/**
 * What other API modules may use from `inventory` (boundaries of epic 05): a new copy's opening
 * stock, written in `listings`' creation transaction, and whether a copy's stock history forbids
 * deleting it (story 05-01); the holds of a checkout (story 05-02, for epic 07: `StockHolds`,
 * no HTTP route). Everything else is internal.
 */
export { openingBalance } from '../opening-balance.js';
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
export { STOCK_HOLD_SWEEP_JOB } from '../stock-hold-sweep.service.js';
