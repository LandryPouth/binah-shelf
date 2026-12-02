import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { RoleGrantsModule } from '../identity/public/index.js';
import { VerifiedPhonesModule } from '../phone-verification/public/index.js';
import { ShopReviewService } from './shop-review.service.js';

/**
 * The admin side of `shops`, imported by `AdminModule`. No controller here: a module the
 * admin space imports holds only admin routes (roles-coverage.spec.ts), and the public and
 * applicant routes live in `ShopsModule`.
 */
@Module({
  imports: [AuditModule, RoleGrantsModule, VerifiedPhonesModule],
  providers: [ShopReviewService],
  exports: [ShopReviewService],
})
export class ShopReviewModule {}
