import { Controller, Get, HttpStatus, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SellerEditionsDto } from '../catalog/public/index.js';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { NOT_APPROVED } from './seller-listings.controller.js';
import { MyListingsService } from './my-listings.service.js';
import { PriceRangeDto, PriceRangeQueryDto } from './seller-listings.dto.js';
import { SellerListingsService } from './seller-listings.service.js';

/** An id that is not a UUID names no edition. */
const editionIdPipe = new ParseUUIDPipe({
  exceptionFactory: () => new ApiError(HttpStatus.NOT_FOUND, 'EDITION_NOT_FOUND', 'Ce livre est introuvable dans le catalogue.'),
});

/**
 * The suggestions of « Le livre » (story 04-02's search, story 04-07) and the price hint (04-06)
 * for a seller of an approved shop. The proposal routes of story 04-04 went with story 04-07: a
 * shop types its book in `POST /v1/seller/listings`. Always the caller's own shop; no shop id anywhere.
 */
@ApiTags('seller')
@Roles('SELLER')
@Controller('seller/editions')
export class SellerEditionsController {
  constructor(
    private readonly listings: SellerListingsService,
    private readonly mine: MyListingsService,
  ) {}

  @Get()
  @ApiQuery({ name: 'q', required: true, description: 'Title, author or ISBN, 1–100 characters' })
  @ApiOkResponse({ type: SellerEditionsDto, description: 'At most 10 suggestions: approved editions, and the caller\'s shop\'s own pending ones (`status`), with every field a tap fills' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'INVALID_QUERY' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiServiceUnavailableResponse({ type: ApiErrorDto, description: 'SEARCH_TOO_SLOW' })
  async find(@CurrentUser() user: SessionUser, @Query('q') q: unknown): Promise<SellerEditionsDto> {
    return { items: await this.listings.findEditions(user, q) };
  }

  @Get(':id/price-range')
  @ApiOkResponse({ type: PriceRangeDto, description: '« Autres « bon état » : 2 000 – 3 500 F » (story 04-06): the edition\'s work, every edition counted (story 04-07); other shops only, 3 at least' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: `condition` missing or unknown' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'EDITION_NOT_FOUND: unknown, or one the shop may not see' })
  async priceRange(@CurrentUser() user: SessionUser, @Param('id', editionIdPipe) id: string, @Query() query: PriceRangeQueryDto): Promise<PriceRangeDto> {
    return { range: await this.mine.priceRange(user, id, query.condition) };
  }
}
