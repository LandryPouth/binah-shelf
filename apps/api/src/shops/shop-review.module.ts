import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { RoleGrants } from '../identity/public/index.js';
import { ShopReviewService } from './shop-review.service.js';

/**
 * The admin side of `shops`, imported by `AdminModule`. No controller here: a module the
 * admin space imports holds only admin routes (roles-coverage.spec.ts), and the public and
 * applicant routes live in `ShopsModule`.
 */
@Module({
  imports: [AuditModule],
  providers: [ShopReviewService, RoleGrants],
  exports: [ShopReviewService],
})
export class ShopReviewModule {}
