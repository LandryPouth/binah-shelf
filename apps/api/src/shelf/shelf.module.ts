import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { ShelfController } from './shelf.controller.js';
import { ShelfService } from './shelf.service.js';

/**
 * « Mon étagère » (story 06-06). Uses only `identity/public` (guard, `@CurrentUser`), the
 * catalog's exported `CatalogCopiesService`, prisma and common (epic 06's `## Boundaries`).
 */
@Module({
  imports: [CatalogModule],
  controllers: [ShelfController],
  providers: [ShelfService],
})
export class ShelfModule {}
