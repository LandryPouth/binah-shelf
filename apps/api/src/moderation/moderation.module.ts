import { Module } from '@nestjs/common';
import { ListingModerationModule } from '../listings/public/index.js';
import { ShopSuspensionModule } from '../shops/public/index.js';
import { AdminListingsController } from './admin-listings.controller.js';
import { AdminShopsController } from './admin-shops.controller.js';

/**
 * Moderation (epic 10): the owner suspends and reinstates shops (story 10-03), removes and
 * restores copies (story 10-04). Uses only `shops/public`, `listings/public`, `identity/public` and common (`moderation-boundaries`); others use only
 * `moderation/public` (`moderation-public-only`). Owns no table: the shop's status is `shops`', the copy's `listings`'.
 */
@Module({
  imports: [ShopSuspensionModule, ListingModerationModule],
  controllers: [AdminShopsController, AdminListingsController],
})
export class ModerationModule {}
