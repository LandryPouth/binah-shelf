import { Module } from '@nestjs/common';
import { BooksController } from './books.controller.js';
import { BooksService } from './books.service.js';
import { CatalogCopiesService } from './catalog-copies.service.js';
import { HomeController } from './home.controller.js';
import { HomeService } from './home.service.js';
import { SearchController } from './search.controller.js';
import { SearchService } from './search.service.js';
import { SellerEditionsService } from './seller-editions.service.js';
import { SitemapBooksController } from './sitemap-books.controller.js';
import { SitemapBooksService } from './sitemap-books.service.js';
import { ShopStockModule } from './shop-stock.service.js';
import { ContentTranslationModule } from '../translation/public/index.js';
import { AuditModule } from '../audit/public/index.js';
import { ImagesModule } from '../common/images/images.module.js';
import { CoverBudget } from './covers/cover-budget.js';
import { CoverSource } from './covers/cover-source.js';
import { createCoverSource } from './covers/covers.config.js';
import { COVER_BUDGET, EditionCovers } from './covers/edition-covers.service.js';

/**
 * Books, and for now the listings and stores that sell them (split out in epics 03–04). The
 * search and the public home read copies and shops only through in-stock-copies.ts, the seam
 * those epics move behind their own interface. `CatalogCopiesService` is the one thing other
 * modules may use (the shelf of story 06-06 reads its copies through it), with
 * `catalog/public` (story 04-02).
 */
@Module({
  // The shops' stock for the public shop pages (story 03-05), provided to every module.
  // A copy's description in the reader's language on the book page (story 12-04).
  // The editions' covers (story 15-01): Open Library, copied to Cloudinary, the takedown journaled.
  imports: [ShopStockModule, ContentTranslationModule, ImagesModule, AuditModule],
  controllers: [BooksController, SearchController, HomeController, SitemapBooksController],
  providers: [
    BooksService,
    SearchService,
    HomeService,
    CatalogCopiesService,
    SellerEditionsService,
    SitemapBooksService,
    EditionCovers,
    { provide: CoverSource, useFactory: () => createCoverSource() },
    { provide: COVER_BUDGET, useValue: new CoverBudget() },
  ],
  // SellerEditionsService: the sellers' edition search (story 04-02), through catalog/public.
  // EditionCovers: the seller's cover lookup and the admin's takedown (story 15-01), through catalog/public.
  exports: [CatalogCopiesService, SellerEditionsService, EditionCovers],
})
export class CatalogModule {}
