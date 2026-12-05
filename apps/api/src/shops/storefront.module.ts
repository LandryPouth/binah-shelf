import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { StorefrontService } from './storefront.service.js';

/**
 * « Ma vitrine » (stories 03-07 and 04-11), imported by `SellerModule`. No controller here: the
 * seller space holds the routes under its own `@Roles` (roles-coverage.spec.ts).
 */
@Module({
  imports: [AuditModule],
  providers: [StorefrontService],
  exports: [StorefrontService],
})
export class StorefrontModule {}
