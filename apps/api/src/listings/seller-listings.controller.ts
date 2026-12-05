import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SellerEditionsDto } from '../catalog/public/index.js';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { CreateListingDto, ListingShopDto, SellerListingDto } from './seller-listings.dto.js';
import { SellerListingsService } from './seller-listings.service.js';

const NOT_APPROVED = 'FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved';

/** « Ajouter un livre » (story 04-02): the caller's own shop, only once approved; no shop id anywhere. */
@ApiTags('seller')
@Roles('SELLER')
@Controller('seller/listings')
export class SellerListingsController {
  constructor(private readonly listings: SellerListingsService) {}

  @Post()
  @ApiCreatedResponse({ type: SellerListingDto, description: 'PUBLISHED (public at once) or DRAFT' })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description:
      'VALIDATION_FAILED, `details` naming each field: price 100–500 000 whole, quantity 1–99, defects required for ACCEPTABLE and ≤ 500 characters, reference ≤ 40, no hidden character, `photoUploadIds` at most 6 distinct uuids; an unknown field (`storeId`, `status`…). PHOTO_REQUIRED: a used copy (not NEW) published without a photo. PHOTO_NOT_AVAILABLE: a photo unknown, another shop’s, not ready, removed, older than 23 h or on a listing already',
  })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'EDITION_NOT_FOUND' })
  create(@CurrentUser() user: SessionUser, @Body() dto: CreateListingDto): Promise<SellerListingDto> {
    return this.listings.create(user, dto);
  }

  @Get('shop')
  @ApiOkResponse({ type: ListingShopDto, description: 'The shop the copies go to, as the preview names it' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  async shop(@CurrentUser() user: SessionUser): Promise<ListingShopDto> {
    const { slug, name } = await this.listings.shop(user);
    return { slug, name };
  }
}

/** « Quel livre ? » (story 04-02): the catalogue's editions, for a seller of an approved shop. */
@ApiTags('seller')
@Roles('SELLER')
@Controller('seller/editions')
export class SellerEditionsController {
  constructor(private readonly listings: SellerListingsService) {}

  @Get()
  @ApiQuery({ name: 'q', required: true, description: 'Title, author or ISBN, 1–100 characters' })
  @ApiOkResponse({ type: SellerEditionsDto })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'INVALID_QUERY' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiServiceUnavailableResponse({ type: ApiErrorDto, description: 'SEARCH_TOO_SLOW' })
  async find(@CurrentUser() user: SessionUser, @Query('q') q: unknown): Promise<SellerEditionsDto> {
    return { items: await this.listings.findEditions(user, q) };
  }
}
