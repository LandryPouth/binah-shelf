import { Module, type OnModuleInit } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { CartModule } from '../cart/public/index.js';
import { CatalogModule, RecentSales } from '../catalog/public/index.js';
import { recentSalesSql } from './recent-sales.js';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../identity/public/index.js';
import { InventoryModule } from '../inventory/public/index.js';
import { NotificationsModule } from '../notifications/public/index.js';
import { PricingModule } from '../pricing/public/index.js';
import { CheckoutController } from './checkout.controller.js';
import { CheckoutService } from './checkout.service.js';
import { forgetAddresses } from './delivery-addresses.js';
import { OrdersController } from './orders.controller.js';
import { OrderPayments } from './mark-paid.js';
import { OrderCancelGuards } from './order-cancel-guards.js';
import { OrderExpiry, OrderExpirySweep } from './order-expiry.service.js';
import { OrdersService } from './orders.service.js';
import { OrderTracking } from './order-tracking.js';
import { OwnerHandoverModule } from './owner-handover.module.js';
import { OwnerHandover } from './owner-handover.service.js';
import { SellerOrdersController } from './seller-orders.controller.js';
import { SellerParcelService } from './seller-parcel.service.js';
import { SellerOrdersService } from './seller-orders.service.js';
import { ReaderOrdersService } from './reader-orders.service.js';

/**
 * Orders (epic 07): created from the reader's cart (`cart/public`) with the copies' snapshot
 * (`catalog/public`) and their holds (`inventory/public`'s `StockHolds`), the shop's pickup point
 * read from `shops/public`; the checkout (story 07-04) and the reader's saved addresses; the
 * payment's order side (`markPaid`) and the seller's « Vos colis » (story 07-06). The only
 * writer of `Order`, `OrderItem`, `OrderStatusHistory` and `DeliveryAddress`
 * (orders-writes.spec.ts); its statuses move only through `order-transitions.ts`. Story 07-05:
 * « Mes commandes », the cancel and « Remettre dans le panier » (`cart/public`), the expiry of an
 * unpaid order on read and by the sweep `ORDER_EXPIRY_SWEEP_JOB`. Story 09-01: the handover by
 * code, written in the journal (`audit/public`). Story 09-03: the reader's new code, the lock's
 * escalation, and the owner's handover by hand (`OwnerHandoverModule`, for the admin desk).
 * Story 09-02: the reader's order tracking on WhatsApp, through epic 11's outbox (`notifications/public`).
 */
@Module({
  imports: [AuditModule, CartModule, CatalogModule, InventoryModule, AccountDeletionHooksModule, NotificationsModule, OwnerHandoverModule, PricingModule],
  controllers: [CheckoutController, OrdersController, SellerOrdersController],
  providers: [OrdersService, CheckoutService, ReaderOrdersService, OrderExpiry, OrderExpirySweep, SellerOrdersService, SellerParcelService, OrderPayments, OrderTracking, OrderCancelGuards],
  // Epic 08's polling job pays through `OrderPayments` (story 08-01) and holds the reader's cancel meanwhile.
  exports: [OrderPayments, OrderCancelGuards],
})
export class OrdersModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly sales: RecentSales,
    private readonly tracking: OrderTracking,
    private readonly ownerHandover: OwnerHandover,
  ) {}

  /** A deleted account is anonymised, never removed (02-06): its saved addresses go; its orders keep their snapshot. */
  onModuleInit(): void {
    this.hooks.register((tx, userId) => forgetAddresses(tx, userId));
    // « Les plus demandés » counts the distinct buyers of paid orders (story 16-03).
    this.sales.register(recentSalesSql);
    // What each order step's WhatsApp message says (story 09-02).
    this.tracking.register();
    // The owner's handover by hand sends the same « Colis remis » as the shop's (story 09-03, review 2).
    this.ownerHandover.onHandedOver((tx, orderId, at) => this.tracking.queue(tx, orderId, 'ORDER_HANDED_OVER', at));
  }
}
