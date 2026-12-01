import { Module, type OnModuleInit } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../identity/public/index.js';
import { ShelfController } from './shelf.controller.js';
import { ShelfService } from './shelf.service.js';

/**
 * « Mon étagère » (story 06-06). Uses only `identity/public` (guard, `@CurrentUser`, the
 * account-deletion hooks), the catalog's exported `CatalogCopiesService`, prisma and common
 * (epic 06's `## Boundaries`).
 */
@Module({
  imports: [CatalogModule, AccountDeletionHooksModule],
  controllers: [ShelfController],
  providers: [ShelfService],
})
export class ShelfModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly shelf: ShelfService,
  ) {}

  /** A deleted account is anonymised, never removed (02-06): its kept copies go with the deletion. */
  onModuleInit(): void {
    this.hooks.register((tx, userId) => this.shelf.forgetReader(tx, userId));
  }
}
