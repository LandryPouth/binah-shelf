import { Controller, Get, HttpStatus, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { IsbnFactsLookupDto, IsbnFactsService, OPEN_LIBRARY_ACCOUNT_SHARES, SellerEditionsDto } from '../catalog/public/index.js';
import { EditionCovers, isbnInvalid } from './covers/edition-covers.service.js';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { PerUserLimit } from '../common/throttler/user-throttler.guard.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { NOT_APPROVED } from './seller-listings.controller.js';
import { MyListingsService } from './my-listings.service.js';
import { EditionCoverDto, PriceRangeDto, PriceRangeQueryDto } from './seller-listings.dto.js';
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
    private readonly covers: EditionCovers,
    private readonly facts: IsbnFactsService,
  ) {}

  @Get('by-isbn')
  @PerUserLimit('perUserIsbnLookup')
  @ApiQuery({ name: 'isbn', required: true, description: 'An ISBN-10 or ISBN-13 with a valid check digit (hyphens and spaces allowed)' })
  @ApiOkResponse({
    type: IsbnFactsLookupDto,
    description:
      '« L\'ISBN d\'abord » (story 15-07): the catalogue edition, else the facts kept, else one lookup at Open Library within 8 s and the process\'s budget; the facts found are locked (`locked`), and held by the server on every write',
  })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'ISBN_INVALID: not a valid ISBN-10 or ISBN-13; nothing is sent' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 10 ISBN lookups a minute for this account' })
  async byIsbn(@CurrentUser() user: SessionUser, @Query('isbn') isbn: unknown): Promise<IsbnFactsLookupDto> {
    const shop = await this.listings.shop(user);
    // The cover stays its own route (15-01; 15-08 moves it to the background): no Cloudinary copy from a lookup.
    return this.facts.lookup(isbn, { accountId: user.id, storeId: shop.id });
  }

  @Get('cover')
  @PerUserLimit('perUserCoverLookup')
  @ApiQuery({ name: 'isbn', required: true, description: 'An ISBN-13 with a valid check digit (hyphens and spaces allowed); an ISBN-10 is refused' })
  @ApiOkResponse({
    type: EditionCoverDto,
    description:
      '« Couverture de l\'édition » (story 15-01): the stored cover, or one lookup at Open Library within 8 s and the process\'s budget (15 a minute; 10 Open Library requests a minute per account, facts lookups included), copied once to Cloudinary',
  })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'ISBN_INVALID: not an ISBN-13 with a valid check digit; nothing is sent' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 10 cover lookups a minute for this account' })
  async cover(@CurrentUser() user: SessionUser, @Query('isbn') isbn: unknown): Promise<EditionCoverDto> {
    await this.listings.shop(user);
    if (typeof isbn !== 'string' || isbn.length > 40) throw isbnInvalid();
    // The account's share of Open Library, the facts lookups' own (story 15-07 review round 2, P2).
    const answer = await this.covers.cover(isbn, new Date(), OPEN_LIBRARY_ACCOUNT_SHARES.for(user.id));
    return { status: answer.status, url: answer.status === 'FOUND' ? answer.url : null };
  }

  @Get()
  @ApiQuery({ name: 'q', required: true, description: 'Title, author or ISBN, 1–100 characters' })
  @ApiOkResponse({ type: SellerEditionsDto, description: 'At most 10 suggestions: any shop\'s editions (story 04-08: no review), with every field a tap fills' })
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
