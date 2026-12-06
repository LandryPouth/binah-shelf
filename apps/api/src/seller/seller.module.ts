import { Module } from '@nestjs/common';
import { StorefrontModule } from '../shops/public/index.js';
import { SellerPingController } from './ping.controller.js';
import { SellerStoreController } from './store.controller.js';

/** The seller space (epics 03–05). Every controller here carries `@Roles(...)`. */
@Module({
  imports: [StorefrontModule],
  controllers: [SellerPingController, SellerStoreController],
})
export class SellerModule {}
