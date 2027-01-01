import { Module, type OnModuleInit } from '@nestjs/common';
import { AuditModule } from '../../audit/public/index.js';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../../identity/public/index.js';
import { AdminRatingsController } from './admin-ratings.controller.js';
import { RatingsController } from './ratings.controller.js';
import { RatingsService } from './ratings.service.js';
import { SellerRatingsController } from './seller-ratings.controller.js';
import { StoreRatingsController } from './store-ratings.controller.js';
import { StoreRatingsService } from './store-ratings.service.js';

/**
 * The blind ratings after a handover (story 18-04). Uses `orders/public` (an order's parties and
 * `handedOverAt`), `disputes/public` (whole refunds), `shops/public` (the caller's own shop),
 * `identity/public`, `audit/public`, prisma and common (`reputation-boundaries`); others use only
 * `reputation/public`. Owns `Rating` (`rating-writes.spec.ts`). Never part of a reliability level.
 */
@Module({
  imports: [AuditModule, AccountDeletionHooksModule],
  controllers: [RatingsController, SellerRatingsController, StoreRatingsController, AdminRatingsController],
  providers: [RatingsService, StoreRatingsService],
})
export class RatingsModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly ratings: RatingsService,
  ) {}

  onModuleInit(): void {
    this.hooks.register((tx, userId) => this.ratings.forgetAccount(tx, userId));
  }
}
