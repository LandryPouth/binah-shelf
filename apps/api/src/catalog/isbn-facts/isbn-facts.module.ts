import { Module } from '@nestjs/common';
import { AuditModule } from '../../audit/public/index.js';
import { BookFactsSource } from './book-facts-source.js';
import { createBookFactsSource } from './isbn-facts.config.js';
import { IsbnFactsService } from './isbn-facts.service.js';

/**
 * A book's facts by ISBN (story 15-07), with no controller: the catalog re-exports it to the
 * sellers' routes, the guichet imports it alone (importing CatalogModule would put the public
 * catalogue routes in the admin space).
 */
@Module({
  imports: [AuditModule],
  providers: [{ provide: BookFactsSource, useFactory: () => createBookFactsSource() }, IsbnFactsService],
  exports: [IsbnFactsService],
})
export class IsbnFactsModule {}
