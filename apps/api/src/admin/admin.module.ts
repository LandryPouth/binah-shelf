import { Module } from '@nestjs/common';
import { PhoneCallbacksModule } from '../phone-verification/public/index.js';
import { ShopReviewModule } from '../shops/public/index.js';
import { ContentTranslationModule } from '../translation/public/index.js';
import { CallbackRequestsController } from './callback-requests.controller.js';
import { AdminPingController } from './ping.controller.js';
import { ShopApplicationsController } from './shop-applications.controller.js';
import { TitleAliasesController } from './title-aliases.controller.js';
import { TranslationController } from './translation.controller.js';
import { AuditModule } from '../audit/public/index.js';

/** The admin desk (epic 10). Every controller here carries `@Roles('ADMIN')`. */
@Module({
  imports: [ShopReviewModule, PhoneCallbacksModule, ContentTranslationModule, AuditModule],
  controllers: [AdminPingController, ShopApplicationsController, CallbackRequestsController, TranslationController, TitleAliasesController],
})
export class AdminModule {}
