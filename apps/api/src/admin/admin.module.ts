import { Module } from '@nestjs/common';
import { PhoneCallbacksModule } from '../phone-verification/public/index.js';
import { ShopReviewModule } from '../shops/public/index.js';
import { ContentTranslationModule } from '../translation/public/index.js';
import { IsbnFactsModule } from '../catalog/public/index.js';
import { CallbackRequestsController } from './callback-requests.controller.js';
import { IsbnFactsController } from './isbn-facts.controller.js';
import { AdminPingController } from './ping.controller.js';
import { ShopApplicationsController } from './shop-applications.controller.js';
import { TranslationController } from './translation.controller.js';

/** The admin desk (epic 10). Every controller here carries `@Roles('ADMIN')`. */
@Module({
  imports: [ShopReviewModule, PhoneCallbacksModule, ContentTranslationModule, IsbnFactsModule],
  controllers: [AdminPingController, ShopApplicationsController, CallbackRequestsController, TranslationController, IsbnFactsController],
})
export class AdminModule {}
