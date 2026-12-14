import { Module, type OnModuleInit } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import {
  AccountDeletionHooks,
  AccountDeletionHooksModule,
} from '../identity/public/index.js';
import { ListingModerationModule } from '../listings/public/index.js';
import { ShopSuspensionModule } from '../shops/public/index.js';
import { AdminListingsController } from './admin-listings.controller.js';
import { AdminReportsController } from './admin-reports.controller.js';
import { AdminShopsController } from './admin-shops.controller.js';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';

/**
 * Moderation (epic 10): the owner suspends and reinstates shops (story 10-03), removes and
 * restores copies (story 10-04); readers report a copy and the owner removes it or dismisses the
 * reports (story 10-05). Uses only `shops/public`, `listings/public`, `identity/public`,
 * `audit/public`, prisma and common (`moderation-boundaries`); others use only `moderation/public`
 * (`moderation-public-only`). Owns `ListingReport` only (`report-writes.spec.ts`): the shop's status
 * is `shops`', the copy's `listings'`. Registers its deletion hook: a deleted account's reports stay, without it.
 */
@Module({
  imports: [
    ShopSuspensionModule,
    ListingModerationModule,
    AuditModule,
    AccountDeletionHooksModule,
  ],
  controllers: [
    AdminShopsController,
    AdminListingsController,
    AdminReportsController,
    ReportsController,
  ],
  providers: [ReportsService],
})
export class ModerationModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly reports: ReportsService,
  ) {}

  onModuleInit(): void {
    this.hooks.register((tx, userId) => this.reports.forgetAccount(tx, userId));
  }
}
