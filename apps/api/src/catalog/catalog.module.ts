import { Module } from '@nestjs/common';
import { BooksController } from './books.controller.js';
import { BooksService } from './books.service.js';
import { SearchController } from './search.controller.js';
import { SearchService } from './search.service.js';

/** Books, and for now the listings and stores that sell them (split out in epics 03–04). */
@Module({ controllers: [BooksController, SearchController], providers: [BooksService, SearchService] })
export class CatalogModule {}
