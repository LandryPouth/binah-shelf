import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { decodeCursor, QUERY_MAX_LENGTH, readSearchQuery, SUGGEST_MIN_LENGTH } from './search-query.js';
import { SearchQueryDto, SearchResultsDto, SuggestQueryDto, SuggestResultsDto } from './search.dto.js';
import { SearchService } from './search.service.js';

@ApiTags('search')
@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  /** Public, throttled like every route (global guard). */
  @Get()
  @ApiOkResponse({ type: SearchResultsDto })
  @ApiBadRequestResponse({
    description: '`INVALID_QUERY`, `INVALID_CURSOR` (an `after` that is not a `next`, or with `page`), or `VALIDATION_FAILED` for an unknown field or a bad page',
    type: ApiErrorDto,
  })
  @ApiServiceUnavailableResponse({ description: '`SEARCH_TOO_SLOW`: the database stopped the search at its time limit', type: ApiErrorDto })
  async search(@Query() params: SearchQueryDto): Promise<SearchResultsDto> {
    const query = readSearchQuery(params.q);
    if (!query)
      throw new ApiError(
        HttpStatus.BAD_REQUEST,
        'INVALID_QUERY',
        `La recherche doit faire entre 1 et ${QUERY_MAX_LENGTH} caractères.`,
      );
    if (params.after === undefined) return this.searchService.search(query, params.page ?? 1);
    const cursor = params.page === undefined ? decodeCursor(params.after) : null;
    if (!cursor) throw new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_CURSOR', 'Cette suite de résultats n’est plus valable : relancez la recherche.');
    return this.searchService.search(query, cursor);
  }

  /**
   * The live search (story 06-05), asked while the reader types. Public; throttled by the
   * global guard, whose counter is kept per route, so typing never eats the full search's budget.
   */
  @Get('suggest')
  @ApiOkResponse({ type: SuggestResultsDto })
  @ApiBadRequestResponse({
    description: `\`INVALID_QUERY\` (fewer than ${SUGGEST_MIN_LENGTH} or more than ${QUERY_MAX_LENGTH} characters), or \`VALIDATION_FAILED\` for an unknown field`,
    type: ApiErrorDto,
  })
  @ApiServiceUnavailableResponse({ description: '`SEARCH_TOO_SLOW`: the database stopped the search at its time limit', type: ApiErrorDto })
  async suggest(@Query() params: SuggestQueryDto): Promise<SuggestResultsDto> {
    const query = readSearchQuery(params.q);
    if (!query || query.text.length < SUGGEST_MIN_LENGTH)
      throw new ApiError(
        HttpStatus.BAD_REQUEST,
        'INVALID_QUERY',
        `La recherche doit faire entre ${SUGGEST_MIN_LENGTH} et ${QUERY_MAX_LENGTH} caractères.`,
      );
    return this.searchService.suggest(query);
  }
}
