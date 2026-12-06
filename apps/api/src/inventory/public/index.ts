/**
 * What other API modules may use from `inventory` (boundaries of epic 05): a new copy's opening
 * stock, written in `listings`' creation transaction (story 05-01); later the holds of a checkout
 * (story 05-02, epic 07). Everything else is internal.
 */
export { openingBalance } from '../opening-balance.js';
export { InventoryModule } from '../inventory.module.js';
