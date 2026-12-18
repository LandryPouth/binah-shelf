import { Controller, Get, Header, HttpStatus, Param, ParseUUIDPipe, Query, StreamableFile } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProduces,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import {
  IsbnFactsLookupDto,
  IsbnFactsService,
  IsbnSuggestionsDto,
  IsbnSuggestionsService,
  OPEN_LIBRARY_ACCOUNT_SHARES,
  SellerEditionsDto,
} from '../catalog/public/index.js';
import { type CoverAnswer, EditionCovers, isbnInvalid } from './covers/edition-covers.service.js';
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
    private readonly isbnSuggestions: IsbnSuggestionsService,
  ) {}

  @Get('isbn-prefix')
  @PerUserLimit('perUserIsbnPrefix')
  @ApiQuery({ name: 'digits', required: true, description: 'The ISBN typed so far, 4 to 13 characters once spaces and hyphens are dropped; digits only, an X only as the 10th' })
  @ApiOkResponse({
    type: IsbnSuggestionsDto,
    description:
      '« L\'ISBN se complète en tapant » (story 15-09): at most 3 catalogue editions whose ISBN starts with the digits (an old ISBN-10 also as 978 + digits; a complete one exactly); nothing when more than 50 match and none is the shop\'s own. A complete ISBN with a wrong check digit: the ISBNs one typo away, `typoOf` set. The catalogue only: never the facts kept from Open Library, never Open Library',
  })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'ISBN_PREFIX_INVALID: fewer than 4 or more than 13 characters, or not an ISBN\'s' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiServiceUnavailableResponse({ type: ApiErrorDto, description: 'SEARCH_TOO_SLOW' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 120 a minute for this account' })
  async isbnPrefix(@CurrentUser() user: SessionUser, @Query('digits') digits: unknown): Promise<IsbnSuggestionsDto> {
    const shop = await this.listings.shop(user);
    const { suggestions, typoOf } = await this.isbnSuggestions.suggest(digits, shop.id);
    const covers = await this.covers.foundUrls(suggestions.map((s) => s.isbn));
    // Field by field: nothing the catalogue read beyond the DTO's keys ever leaves.
    return {
      suggestions: suggestions.map((s) => ({
        editionId: s.editionId,
        isbn: s.isbn,
        title: s.title,
        author: s.author,
        publisher: s.publisher,
        publishedYear: s.publishedYear,
        coverUrl: covers.get(s.isbn) ?? null,
        ownShop: s.ownShop,
      })),
      typoOf,
    };
  }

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
      '« Couverture de l\'édition » (story 15-01, 15-08): answered at once from what is stored, never calling Open Library in the request. An ISBN nobody fetched is queued, fetched in the background (60 s, one retry) and PENDING; the cover found is held until a copy of that ISBN is published, then copied to Cloudinary. Queuing spends one of the account\'s 10 Open Library requests a minute (facts lookups included)',
  })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'ISBN_INVALID: not an ISBN-13 with a valid check digit; nothing is queued' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 10 cover lookups a minute for this account' })
  async cover(@CurrentUser() user: SessionUser, @Query('isbn') isbn: unknown): Promise<EditionCoverDto> {
    await this.listings.shop(user);
    if (typeof isbn !== 'string' || isbn.length > 40) throw isbnInvalid();
    // The account's share of Open Library, the facts lookups' own (story 15-07 review round 2, P2).
    return coverDto(await this.covers.cover(isbn, new Date(), OPEN_LIBRARY_ACCOUNT_SHARES.for(user.id)));
  }

  @Get('cover/state')
  @PerUserLimit('perUserCoverState')
  // Polled: always the current state, never a cached one.
  @Header('Cache-Control', 'no-store')
  @ApiQuery({ name: 'isbn', required: true, description: 'An ISBN-13 with a valid check digit' })
  @ApiOkResponse({
    type: EditionCoverDto,
    description: 'Story 15-08: where the cover of an ISBN already looked up stands, for the studio\'s polling while it is PENDING. Never queues a fetch: what the lookup would queue is UNKNOWN',
  })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'ISBN_INVALID: not an ISBN-13 with a valid check digit' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 30 cover states or previews a minute for this account' })
  async coverState(@CurrentUser() user: SessionUser, @Query('isbn') isbn: unknown): Promise<EditionCoverDto> {
    await this.listings.shop(user);
    if (typeof isbn !== 'string' || isbn.length > 40) throw isbnInvalid();
    return coverDto(await this.covers.cover(isbn, new Date(), undefined, { queue: false }));
  }

  @Get('cover/preview')
  @PerUserLimit('perUserCoverState')
  @Header('Cache-Control', 'private, max-age=3600')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiQuery({ name: 'isbn', required: true, description: 'An ISBN-13 with a valid check digit' })
  @ApiProduces('image/jpeg', 'image/png', 'image/webp')
  @ApiOkResponse({
    schema: { type: 'string', format: 'binary' },
    description: 'Story 15-08: the image of a cover fetched and held until a copy of the ISBN is published, as stored (never Open Library\'s URL: the browser never calls it); `Cache-Control: private`',
  })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'ISBN_INVALID: not an ISBN-13 with a valid check digit' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'COVER_NOT_FOUND: no cover held for this ISBN (none fetched, already dropped, or taken down)' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 30 cover states or previews a minute for this account' })
  async coverPreview(@CurrentUser() user: SessionUser, @Query('isbn') isbn: unknown): Promise<StreamableFile> {
    await this.listings.shop(user);
    if (typeof isbn !== 'string' || isbn.length > 40) throw isbnInvalid();
    const held = await this.covers.preview(isbn);
    return new StreamableFile(held.bytes, { type: held.type, length: held.bytes.length });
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

/** The lookup's answer as the API says it (`EditionCoverDto`). */
function coverDto(answer: CoverAnswer): EditionCoverDto {
  if (answer.status === 'FOUND') return { status: 'FOUND', url: answer.url, previewUrl: answer.previewUrl };
  return { status: answer.status, url: null, previewUrl: null };
}
