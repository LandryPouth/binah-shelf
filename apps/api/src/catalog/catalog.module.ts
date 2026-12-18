import { Module } from '@nestjs/common';
import { BooksController } from './books.controller.js';
import { BooksService } from './books.service.js';
import { CatalogCopiesService } from './catalog-copies.service.js';
import { HomeController } from './home.controller.js';
import { HomeService } from './home.service.js';
import { DiscoverController } from './discover.controller.js';
import { DiscoverService } from './discover.service.js';
import { RecentSales } from './recent-sales.js';
import { SearchController } from './search.controller.js';
import { SearchService } from './search.service.js';
import { SellerEditionsService } from './seller-editions.service.js';
import { IsbnSuggestionsService } from './isbn-suggestions.service.js';
import { SitemapBooksController } from './sitemap-books.controller.js';
import { SitemapBooksService } from './sitemap-books.service.js';
import { ShopStockModule } from './shop-stock.service.js';
import { ContentTranslationModule } from '../translation/public/index.js';
import { TITLE_LINK_SOURCES } from './title-links/title-link-source.js';
import { createTitleLinkSources } from './title-links/title-links.config.js';
import { TitleLinksJob } from './title-links/title-links.job.js';
import { IsbnFactsModule } from './isbn-facts/isbn-facts.module.js';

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
  imports: [ShopStockModule, ContentTranslationModule, IsbnFactsModule],
  controllers: [BooksController, SearchController, HomeController, DiscoverController, SitemapBooksController],
  providers: [
    BooksService,
    SearchService,
    HomeService,
    CatalogCopiesService,
    SellerEditionsService,
    IsbnSuggestionsService,
    SitemapBooksService,
    // The titles found in the open sources (story 15-05): the job and its sources.
    { provide: TITLE_LINK_SOURCES, useFactory: () => createTitleLinkSources() },
    TitleLinksJob,
    DiscoverService,
    RecentSales,
  ],
  // SellerEditionsService: the sellers' edition search (story 04-02), through catalog/public; IsbnFactsService (story 15-07).
  // RecentSales: `orders` registers the copies it sold, for « Les plus demandés » (story 16-03).
  exports: [CatalogCopiesService, SellerEditionsService, IsbnSuggestionsService, RecentSales, IsbnFactsModule],
})
export class CatalogModule {}
