import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/public/index.js';
import { ImagesModule } from '../common/images/images.module.js';
import { CoversModule } from './covers/covers.module.js';
import { EditionCoversController } from './edition-covers.controller.js';
import { MyListingsService } from './my-listings.service.js';
import { PhotoCleanup } from './photo-cleanup.service.js';
import { PhotoUploadsController } from './photo-uploads.controller.js';
import { PhotoUploadsService } from './photo-uploads.service.js';
import { RequestPhotoUploadsController } from './request-photo-uploads.controller.js';
import { SellerEditionsController } from './seller-editions.controller.js';
import { SellerListingsController } from './seller-listings.controller.js';
import { SellerListingsService } from './seller-listings.service.js';

/**
 * A seller's copies (epic 04): the only module that writes `Listing` and its photos (story 04-03:
 * signed direct upload to Cloudinary through `common/images`, the daily cleanup of orphans). It
 * reads the caller's approved shop from `shops/public` and the catalogue's editions from
 * `catalog/public`; readers read copies through the catalogue's seam (in-stock-copies.ts). A
 * reader's request cover (story 11-04) goes through the same pipeline (`/v1/request-photos`), and
 * `requests` takes it through `RequestPhotos` (listings/public).
 */
@Module({
  // The editions' covers (story 15-01): Open Library, copied once to Cloudinary, the takedown journaled.
  imports: [CatalogModule, ImagesModule, CoversModule],
  // EditionCoversController: the admin's « Retirer cette couverture » (story 15-01).
  controllers: [SellerListingsController, SellerEditionsController, PhotoUploadsController, RequestPhotoUploadsController, EditionCoversController],
  providers: [SellerListingsService, MyListingsService, PhotoUploadsService, PhotoCleanup],
})
export class ListingsModule {}
