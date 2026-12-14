import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { ListingModerationService } from './listing-moderation.service.js';

/**
 * Removing and restoring a copy (story 10-04), imported by `ModerationModule` (the admin's routes).
 * No controller here: the routes live in `moderation` under its `@Roles('ADMIN')`.
 */
@Module({
  imports: [AuditModule],
  providers: [ListingModerationService],
  exports: [ListingModerationService],
})
export class ListingModerationModule {}
