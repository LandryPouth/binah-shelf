import { Module } from '@nestjs/common';
import { StockAlertsController } from './stock-alerts.controller.js';
import { StockAlertsService } from './stock-alerts.service.js';
import { StockHistoryController } from './stock-history.controller.js';
import { StockHistoryService } from './stock-history.service.js';
import { StockHoldSweep } from './stock-hold-sweep.service.js';
import { StockHolds } from './stock-holds.service.js';
import { StockMovementsController } from './stock-movements.controller.js';
import { StockMovementsService } from './stock-movements.service.js';

/**
 * A copy's stock (epic 05): the only writer of `Listing.quantity` (and, from stories 05-02 and
 * 05-04, `reservedQuantity` and `lowStockThreshold`) and the owner of `StockMovement`. It reads the
 * caller's approved shop from `shops/public`; `listings` opens a new copy's stock through
 * `inventory/public` (`openingBalance`), in its creation's transaction. Holds for a checkout
 * (story 05-02): `StockHolds`, exported for epic 07 through `inventory/public`, and their sweep. Story 05-03 reads
 * the history (`StockHistoryController`); story 05-04 the low-stock threshold and counts (`StockAlertsController`).
 */
@Module({
  controllers: [StockMovementsController, StockHistoryController, StockAlertsController],
  providers: [StockMovementsService, StockHistoryService, StockHolds, StockHoldSweep, StockAlertsService],
  exports: [StockHolds],
})
export class InventoryModule {}
