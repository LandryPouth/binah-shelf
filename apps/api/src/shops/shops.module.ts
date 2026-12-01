import { Module } from '@nestjs/common';
import { PublicStoresController } from './public-stores.controller.js';
import { PublicStoresService } from './public-stores.service.js';
import { ShopApplicationController } from './shop-application.controller.js';
import { ShopApplicationService } from './shop-application.service.js';

/**
 * Shops (epic 03): a reader's application and the public shop pages. The admin's review is
 * `ShopReviewModule` (shops/public), imported by `AdminModule`.
 */
@Module({
  controllers: [ShopApplicationController, PublicStoresController],
  providers: [ShopApplicationService, PublicStoresService],
})
export class ShopsModule {}
