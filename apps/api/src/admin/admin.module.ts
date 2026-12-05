import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { EditionSearchModule } from '../catalog/public/index.js';
import { PhoneCallbacksModule } from '../phone-verification/public/index.js';
import { ShopReviewModule, StoreChangeRequestsModule } from '../shops/public/index.js';
import { BookReferenceReviewService } from './book-reference-review.service.js';
import { BookReferencesController } from './book-references.controller.js';
import { CallbackRequestsController } from './callback-requests.controller.js';
import { AdminPingController } from './ping.controller.js';
import { ShopApplicationsController } from './shop-applications.controller.js';
import { StoreChangeRequestsController } from './store-change-requests.controller.js';

/** The admin desk (epic 10). Every controller here carries `@Roles('ADMIN')`. */
@Module({
  imports: [ShopReviewModule, PhoneCallbacksModule, StoreChangeRequestsModule, EditionSearchModule, AuditModule],
  controllers: [AdminPingController, ShopApplicationsController, CallbackRequestsController, StoreChangeRequestsController, BookReferencesController],
  // Story 04-05: the « Fiches livres » decisions hold their transaction here (epic 04 boundaries).
  providers: [BookReferenceReviewService],
})
export class AdminModule {}
