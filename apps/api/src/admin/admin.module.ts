import { Module } from '@nestjs/common';
import { ShopReviewModule } from '../shops/public/index.js';
import { AdminPingController } from './ping.controller.js';
import { ShopApplicationsController } from './shop-applications.controller.js';

/** The admin desk (epic 10). Every controller here carries `@Roles('ADMIN')`. */
@Module({
  imports: [ShopReviewModule],
  controllers: [AdminPingController, ShopApplicationsController],
})
export class AdminModule {}
