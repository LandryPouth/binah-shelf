import { Module } from '@nestjs/common';
import { PhoneCallbacksModule } from '../phone-verification/public/index.js';
import { ShopReviewModule } from '../shops/public/index.js';
import { CallbackRequestsController } from './callback-requests.controller.js';
import { AdminPingController } from './ping.controller.js';
import { ShopApplicationsController } from './shop-applications.controller.js';

/** The admin desk (epic 10). Every controller here carries `@Roles('ADMIN')`. */
@Module({
  imports: [ShopReviewModule, PhoneCallbacksModule],
  controllers: [AdminPingController, ShopApplicationsController, CallbackRequestsController],
})
export class AdminModule {}
