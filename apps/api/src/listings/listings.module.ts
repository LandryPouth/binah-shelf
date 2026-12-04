import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/public/index.js';
import { SellerEditionsController } from './seller-editions.controller.js';
import { SellerListingsController } from './seller-listings.controller.js';
import { SellerListingsService } from './seller-listings.service.js';

/**
 * A seller's copies (epic 04): the only module that writes `Listing` (and, from 04-03, its
 * photos). It reads the caller's approved shop from `shops/public` and the catalogue's editions
 * from `catalog/public`; readers read copies through the catalogue's seam (in-stock-copies.ts).
 */
@Module({
  imports: [CatalogModule],
  controllers: [SellerListingsController, SellerEditionsController],
  providers: [SellerListingsService],
})
export class ListingsModule {}
