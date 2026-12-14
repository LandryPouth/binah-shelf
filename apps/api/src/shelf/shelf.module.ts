import { Module, type OnModuleInit } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../identity/public/index.js';
import { NotificationsModule, NotificationsService } from '../notifications/public/index.js';
import { ShelfAlertsSweep } from './shelf-alerts.sweep.js';
import { ShelfController } from './shelf.controller.js';
import { ShelfService } from './shelf.service.js';

/**
 * « Mon étagère » (story 06-06) and its alerts (story 11-06). Uses only `identity/public` (guard,
 * `@CurrentUser`, the account-deletion hooks), the catalog's exported `CatalogCopiesService`
 * (`catalog/public`), `notifications/public`, prisma and common (epics 06 and 11's `## Boundaries`).
 * Registers what `SHELF_PRICE_DROP` and `SHELF_BACK_IN_STOCK` messages say; other modules reach it
 * through `shelf/public` only.
 */
@Module({
  imports: [CatalogModule, AccountDeletionHooksModule, NotificationsModule],
  controllers: [ShelfController],
  providers: [ShelfService, ShelfAlertsSweep],
  exports: [ShelfService],
})
export class ShelfModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly shelf: ShelfService,
    private readonly notifications: NotificationsService,
    private readonly alerts: ShelfAlertsSweep,
  ) {}

  /** A deleted account is anonymised, never removed (02-06): its kept copies go with the deletion. */
  onModuleInit(): void {
    this.hooks.register((tx, userId) => this.shelf.forgetReader(tx, userId));
    this.notifications.render('SHELF_PRICE_DROP', (userId, language) => this.alerts.priceDropMessage(userId, language));
    this.notifications.render('SHELF_BACK_IN_STOCK', (listingId, language, userId) => this.alerts.backInStockMessage(listingId, language, userId));
  }
}
