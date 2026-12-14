import { Module } from '@nestjs/common';
import { DeliverySettingsModule, ShopSuspensionModule, StorefrontModule } from '../shops/public/index.js';
import { SellerDeliveryController } from './delivery.controller.js';
import { SellerPingController } from './ping.controller.js';
import { SellerStoreController } from './store.controller.js';

/** The seller space (epics 03–05, 07). Every controller here carries `@Roles(...)`. */
@Module({
  imports: [StorefrontModule, DeliverySettingsModule, ShopSuspensionModule],
  controllers: [SellerPingController, SellerStoreController, SellerDeliveryController],
})
export class SellerModule {}
