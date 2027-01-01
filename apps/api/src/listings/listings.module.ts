import { IsbnFactsReportsController } from './isbn-facts-reports.controller.js';
import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { CatalogModule } from '../catalog/public/index.js';
import { ImagesModule } from '../common/images/images.module.js';
import { CopyPublishedHooksModule } from './copy-published-hooks.js';
import { TitlesSeparatedHooksModule } from './titles-separated-hooks.js';
import { CoversModule } from './covers/covers.module.js';
import { DraftsController } from './drafts/drafts.controller.js';
import { DraftsService } from './drafts/drafts.service.js';
import { EditionCoversController } from './edition-covers.controller.js';
import { MyListingsService } from './my-listings.service.js';
import { PhotoCleanup } from './photo-cleanup.service.js';
import { PhotoUploadsController } from './photo-uploads.controller.js';
import { PhotoUploadsService } from './photo-uploads.service.js';
import { RequestPhotoUploadsController } from './request-photo-uploads.controller.js';
import { SellerEditionTitlesController } from './seller-edition-titles.controller.js';
import { SellerEditionsController } from './seller-editions.controller.js';
import { SellerListingsController } from './seller-listings.controller.js';
import { SellerListingsService } from './seller-listings.service.js';
import { TitleAliasesController } from './title-alias-removal.controller.js';
import { TitleLinksController } from './title-links.controller.js';

/**
 * A seller's copies (epic 04): the only module that writes `Listing` and its photos (story 04-03:
 * signed direct upload to Cloudinary through `common/images`, the daily cleanup of orphans). It
 * reads the caller's approved shop from `shops/public` and the catalogue's editions from
 * `catalog/public`; readers read copies through the catalogue's seam (in-stock-copies.ts). A
 * reader's request cover (story 11-04) goes through the same pipeline (`/v1/request-photos`), and
 * `requests` takes it through `RequestPhotos` (listings/public).
 */
@Module({
  // The admin's « Retirer ce titre » journals its removal (story 15-03); the editions' covers (story 15-01):
  // Open Library, copied once to Cloudinary, the takedown journaled.
  imports: [
    CatalogModule,
    ImagesModule,
    AuditModule,
    CoversModule,
    CopyPublishedHooksModule,
    TitlesSeparatedHooksModule,
  ],
  // EditionCoversController: the admin's « Retirer cette couverture » (story 15-01).
  // IsbnFactsReportsController: « Signaler une erreur » on a book's facts (story 15-07).
  controllers: [
    SellerListingsController,
    SellerEditionsController,
    SellerEditionTitlesController,
    PhotoUploadsController,
    RequestPhotoUploadsController,
    TitleAliasesController,
    TitleLinksController,
    EditionCoversController,
    DraftsController,
    IsbnFactsReportsController,
  ],
  // DraftsController/Service: the studio's drafts (story 15-06), published through the two services above.
  providers: [SellerListingsService, MyListingsService, PhotoUploadsService, PhotoCleanup, DraftsService],
})
export class ListingsModule {}
