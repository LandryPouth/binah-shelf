import { Module, type OnModuleInit } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../identity/public/index.js';
import { PhoneVerificationModule } from '../phone-verification/public/index.js';
import { ContentTranslationModule } from '../translation/public/index.js';
import { PublicStoresController } from './public-stores.controller.js';
import { PublicStoresService } from './public-stores.service.js';
import { ShopApplicationController } from './shop-application.controller.js';
import { ShopApplicationService } from './shop-application.service.js';
import { SitemapStoresController } from './sitemap-stores.controller.js';
import { SitemapStoresService } from './sitemap-stores.service.js';

/**
 * Shops (epic 03): a reader's application and the public shop pages. The admin's review is
 * `ShopReviewModule` (shops/public), imported by `AdminModule`.
 */
@Module({
  imports: [PhoneVerificationModule, AuditModule, AccountDeletionHooksModule, ContentTranslationModule],
  controllers: [ShopApplicationController, PublicStoresController, SitemapStoresController],
  providers: [ShopApplicationService, PublicStoresService, SitemapStoresService],
})
export class ShopsModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly applications: ShopApplicationService,
  ) {}

  /** A deleted owner's application is refused and its number and address cleared (story 03-04). */
  onModuleInit(): void {
    this.hooks.register((tx, userId) => this.applications.forgetOwner(tx, userId));
  }
}
