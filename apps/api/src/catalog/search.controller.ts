import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { QUERY_MAX_LENGTH, readSearchQuery } from './search-query.js';
import { SearchQueryDto, SearchResultsDto } from './search.dto.js';
import { SearchService } from './search.service.js';

@ApiTags('search')
@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  /** Public, throttled like every route (global guard). */
  @Get()
  @ApiOkResponse({ type: SearchResultsDto })
  @ApiBadRequestResponse({ description: '`INVALID_QUERY`, or `VALIDATION_FAILED` for an unknown field or a bad page', type: ApiErrorDto })
  async search(@Query() params: SearchQueryDto): Promise<SearchResultsDto> {
    const query = readSearchQuery(params.q);
    if (!query)
      throw new ApiError(
        HttpStatus.BAD_REQUEST,
        'INVALID_QUERY',
        `La recherche doit faire entre 1 et ${QUERY_MAX_LENGTH} caractères.`,
      );
    return this.searchService.search(query, params.page ?? 1);
  }
}
