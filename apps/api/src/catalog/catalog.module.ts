import { Module } from '@nestjs/common';
import { BooksController } from './books.controller.js';
import { BooksService } from './books.service.js';
import { HomeController } from './home.controller.js';
import { HomeService } from './home.service.js';
import { SearchController } from './search.controller.js';
import { SearchService } from './search.service.js';

/**
 * Books, and for now the listings and stores that sell them (split out in epics 03–04). The
 * search reads copies and shops only through `inStockCopies` (in-stock-copies.ts), the seam
 * those epics move behind their own interface. The public home (`HomeService`) reads the
 * same tables for its own lists (newest copies, shops in stock) until then.
 */
@Module({
  controllers: [BooksController, SearchController, HomeController],
  providers: [BooksService, SearchService, HomeService],
})
export class CatalogModule {}
