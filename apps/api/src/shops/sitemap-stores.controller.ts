import { Controller, Get, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { SitemapPageDto, SitemapQueryDto } from '../common/sitemap/sitemap.dto.js';
import { SitemapStoresService } from './sitemap-stores.service.js';

/** Public, throttled like every route (global guard): the approved shops' slugs for the web's `/sitemap.xml` (story 14-06). */
@ApiTags('sitemap')
@Controller('sitemap')
export class SitemapStoresController {
  constructor(private readonly stores: SitemapStoresService) {}

  @Get('stores')
  @ApiOkResponse({ type: SitemapPageDto })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: '`VALIDATION_FAILED`: a cursor that is not a slug, or an unknown field' })
  list(@Query() query: SitemapQueryDto): Promise<SitemapPageDto> {
    return this.stores.page(query.cursor);
  }
}
