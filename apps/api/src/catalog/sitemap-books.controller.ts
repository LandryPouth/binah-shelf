import { Controller, Get, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { BookSitemapPageDto, SitemapQueryDto } from '../common/sitemap/sitemap.dto.js';
import { SitemapBooksService } from './sitemap-books.service.js';

/** Public, throttled like every route (global guard): the slugs the web's `/sitemap.xml` lists (story 14-06). */
@ApiTags('sitemap')
@Controller('sitemap')
export class SitemapBooksController {
  constructor(private readonly books: SitemapBooksService) {}

  @Get('books')
  @ApiOkResponse({ type: BookSitemapPageDto })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: '`VALIDATION_FAILED`: a cursor that is not a slug, or an unknown field' })
  list(@Query() query: SitemapQueryDto): Promise<BookSitemapPageDto> {
    return this.books.page(query.cursor);
  }
}
