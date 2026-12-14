import { Module } from '@nestjs/common';
import { ShopSuspensionModule } from '../shops/public/index.js';
import { AdminShopsController } from './admin-shops.controller.js';

/**
 * Moderation (epic 10, story 10-03): the owner suspends and reinstates shops. Uses only
 * `shops/public`, `identity/public` and common (`moderation-boundaries`); others use only
 * `moderation/public` (`moderation-public-only`). Owns no table: the shop's status is `shops`'.
 */
@Module({
  imports: [ShopSuspensionModule],
  controllers: [AdminShopsController],
})
export class ModerationModule {}
