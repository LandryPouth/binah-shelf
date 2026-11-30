import { Module } from '@nestjs/common';
import { BooksController } from './books.controller.js';
import { BooksService } from './books.service.js';
import { SearchController } from './search.controller.js';
import { SearchService } from './search.service.js';

/**
 * Books, and for now the listings and stores that sell them (split out in epics 03–04). The
 * search reads copies and shops only through `inStockCopies` (in-stock-copies.ts), the seam
 * those epics move behind their own interface.
 */
@Module({ controllers: [BooksController, SearchController], providers: [BooksService, SearchService] })
export class CatalogModule {}
