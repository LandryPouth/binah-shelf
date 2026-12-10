import { Module } from '@nestjs/common';
import { CartModule } from '../cart/public/index.js';
import { CatalogModule } from '../catalog/public/index.js';
import { InventoryModule } from '../inventory/public/index.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';

/**
 * Orders (epic 07): created from the reader's cart (`cart/public`) with the copies' snapshot
 * (`catalog/public`) and their holds (`inventory/public`'s `StockHolds`), the shop's pickup point
 * read from `shops/public`. The only writer of `Order`, `OrderItem` and `OrderStatusHistory`
 * (orders-writes.spec.ts); its statuses move only through `order-transitions.ts`.
 */
@Module({
  imports: [CartModule, CatalogModule, InventoryModule],
  controllers: [OrdersController],
  providers: [OrdersService],
})
export class OrdersModule {}
