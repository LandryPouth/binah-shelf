import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { ShopSuspensionService } from './shop-suspension.service.js';

/**
 * Suspending and reinstating a shop (story 10-03), imported by `ModerationModule` (the admin's
 * routes) and `SellerModule` (the owner reads why). No controller here: each space holds its own
 * routes under its own `@Roles` (roles-coverage.spec.ts).
 */
@Module({
  imports: [AuditModule],
  providers: [ShopSuspensionService],
  exports: [ShopSuspensionService],
})
export class ShopSuspensionModule {}
