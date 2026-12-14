import { Controller, Get, HttpStatus, Query, Res } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { ApiBadRequestResponse, ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { hasFilter, readSearchFilters } from './search-filters.js';
import { decodeCursor, QUERY_MAX_LENGTH, readSearchQuery, searchScope, SUGGEST_MIN_LENGTH } from './search-query.js';
import { CopyResultsDto, SearchQueryDto, SearchResultsDto, SuggestQueryDto, SuggestResultsDto } from './search.dto.js';
import { SearchService } from './search.service.js';

/** How long a suggestion may be reused: a copy sold out meanwhile still shows that long; its page says so. */
export const SUGGEST_MAX_AGE_S = 30;

@ApiTags('search')
@Controller('search')
export class SearchController {
  constructor(
    private readonly searchService: SearchService,
    private readonly adapterHost: HttpAdapterHost,
  ) {}

  /** Public, throttled like every route (global guard). */
  @Get()
  @ApiOkResponse({ type: SearchResultsDto })
  @ApiBadRequestResponse({
    description:
      '`INVALID_QUERY` (out of bounds, or absent with no filter), `INVALID_FILTER` (an unknown or malformed filter or sort, a minimum price above the maximum), `INVALID_CURSOR` (an `after` that is not a `next`, with `page`, or made for another sort), or `VALIDATION_FAILED` for an unknown field or a bad page',
    type: ApiErrorDto,
  })
  @ApiServiceUnavailableResponse({ description: '`SEARCH_TOO_SLOW`: the database stopped the search at its time limit', type: ApiErrorDto })
  async search(@Query() params: SearchQueryDto): Promise<SearchResultsDto> {
    const read = readSearchFilters(params);
    if (!read.ok) throw new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_FILTER', read.message);
    const { filters, sort } = read;
    // Words are optional only when a filter narrows the results (« Scolaire » alone); a blank `q` is no words.
    const blank = params.q === undefined || (typeof params.q === 'string' && params.q.trim() === '');
    const query = blank ? null : readSearchQuery(params.q);
    if (blank ? !hasFilter(filters) : query === null)
      throw new ApiError(
        HttpStatus.BAD_REQUEST,
        'INVALID_QUERY',
        `La recherche doit faire entre 1 et ${QUERY_MAX_LENGTH} caractères.`,
      );
    const lang = params.lang ?? null;
    if (params.after === undefined) return this.searchService.search(query, params.page ?? 1, { filters, sort, lang });
    const cursor = params.page === undefined ? decodeCursor(params.after) : null;
    // A cursor continues the order and the search (words, filters, page language) it was made for, never another one.
    if (!cursor || cursor.sort !== sort || cursor.scope !== searchScope(query, filters, lang))
      throw new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_CURSOR', 'Cette suite de résultats n’est plus valable : relancez la recherche.');
    return this.searchService.search(query, cursor, { filters, sort, lang });
  }

  /**
   * A shop's copies (story 04-10): its page keeps one card per copy, each opening its own offer,
   * while the search shows one card per book. The search's parameters, `store` required. Public,
   * throttled like every route (global guard).
   */
  @Get('copies')
  @ApiOkResponse({ type: CopyResultsDto })
  @ApiBadRequestResponse({
    description:
      '`INVALID_FILTER` (no `store`, an unknown or malformed filter or sort), `INVALID_QUERY` (out of bounds), `INVALID_CURSOR` (an `after` that is not a `next` of this list, with `page`, or made for another sort or search), or `VALIDATION_FAILED` for an unknown field or a bad page',
    type: ApiErrorDto,
  })
  @ApiServiceUnavailableResponse({ description: '`SEARCH_TOO_SLOW`: the database stopped the search at its time limit', type: ApiErrorDto })
  async copies(@Query() params: SearchQueryDto): Promise<CopyResultsDto> {
    const read = readSearchFilters(params);
    if (!read.ok) throw new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_FILTER', read.message);
    const { filters, sort } = read;
    if (filters.store === null) throw new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_FILTER', 'Choisissez une boutique.');
    const blank = params.q === undefined || (typeof params.q === 'string' && params.q.trim() === '');
    const query = blank ? null : readSearchQuery(params.q);
    if (!blank && query === null)
      throw new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_QUERY', `La recherche doit faire entre 1 et ${QUERY_MAX_LENGTH} caractères.`);
    if (params.after === undefined) return this.searchService.copies(query, params.page ?? 1, { filters, sort });
    const cursor = params.page === undefined ? decodeCursor(params.after, 'copy') : null;
    if (!cursor || cursor.sort !== sort || cursor.scope !== searchScope(query, filters))
      throw new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_CURSOR', 'Cette suite de résultats n’est plus valable : relancez la recherche.');
    return this.searchService.copies(query, cursor, { filters, sort });
  }

  /**
   * The live search (story 06-05), asked while the reader types. Public; throttled by the
   * global guard, whose counter is kept per route, so typing never eats the full search's budget.
   * An answer names nobody and is the same for every reader: the browser and shared caches may
   * reuse it for SUGGEST_MAX_AGE_S (a backspace, the same prefix typed again, a crowd typing
   * « mo ») instead of running the search again. Only an answer carries it, set once the search
   * succeeded: Nest's `@Header` would also mark a refusal or a 503 as reusable.
   */
  @Get('suggest')
  @ApiOkResponse({ type: SuggestResultsDto, description: `Cached for ${SUGGEST_MAX_AGE_S} s (Cache-Control, shared caches included).` })
  @ApiBadRequestResponse({
    description: `\`INVALID_QUERY\` (fewer than ${SUGGEST_MIN_LENGTH} or more than ${QUERY_MAX_LENGTH} characters), or \`VALIDATION_FAILED\` for an unknown field`,
    type: ApiErrorDto,
  })
  @ApiServiceUnavailableResponse({ description: '`SEARCH_TOO_SLOW`: the database stopped the search at its time limit', type: ApiErrorDto })
  async suggest(@Query() params: SuggestQueryDto, @Res({ passthrough: true }) res: unknown): Promise<SuggestResultsDto> {
    const query = readSearchQuery(params.q);
    if (!query || query.text.length < SUGGEST_MIN_LENGTH)
      throw new ApiError(
        HttpStatus.BAD_REQUEST,
        'INVALID_QUERY',
        `La recherche doit faire entre ${SUGGEST_MIN_LENGTH} et ${QUERY_MAX_LENGTH} caractères.`,
      );
    const answer = await this.searchService.suggest(query, params.lang ?? null);
    this.adapterHost.httpAdapter.setHeader(res, 'Cache-Control', `public, max-age=${SUGGEST_MAX_AGE_S}, s-maxage=${SUGGEST_MAX_AGE_S}`);
    return answer;
  }
}
