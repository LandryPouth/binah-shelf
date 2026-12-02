import { Module } from '@nestjs/common';
import { PhoneCallbacksModule } from '../phone-verification/public/index.js';
import { ShopReviewModule, StoreChangeRequestsModule } from '../shops/public/index.js';
import { CallbackRequestsController } from './callback-requests.controller.js';
import { AdminPingController } from './ping.controller.js';
import { ShopApplicationsController } from './shop-applications.controller.js';
import { StoreChangeRequestsController } from './store-change-requests.controller.js';

/** The admin desk (epic 10). Every controller here carries `@Roles('ADMIN')`. */
@Module({
  imports: [ShopReviewModule, PhoneCallbacksModule, StoreChangeRequestsModule],
  controllers: [AdminPingController, ShopApplicationsController, CallbackRequestsController, StoreChangeRequestsController],
})
export class AdminModule {}
