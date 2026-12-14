import { Body, Controller, Delete, Get, Headers, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { PerUserLimit } from '../common/throttler/user-throttler.guard.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { MyListingsService } from './my-listings.service.js';
import { CreateListingDto, ListingShopDto, MyListingDto, MyListingsDto, SellerListingDto, UpdateListingDto } from './seller-listings.dto.js';
import { SellerListingsService } from './seller-listings.service.js';

export const NOT_APPROVED = 'FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved';

/** An id that is not a UUID names no copy. */
const listingIdPipe = new ParseUUIDPipe({
  exceptionFactory: () => new ApiError(HttpStatus.NOT_FOUND, 'LISTING_NOT_FOUND', 'Ce livre est introuvable dans votre boutique.'),
});

const NOT_YOURS = 'LISTING_NOT_FOUND: unknown, or another shop\'s copy (its existence is not said)';
/** The reads of « Mes livres » need a shop, not its approval (review 04-06 P3-2). */
const NO_SHOP = 'FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop (one whose approval was taken away still reads its copies)';

/**
 * « Ajouter un livre » (story 04-02) and « Mes livres » (story 04-06): the caller's own shop,
 * only once approved; no shop id anywhere.
 */
@ApiTags('seller')
@Roles('SELLER')
@Controller('seller/listings')
export class SellerListingsController {
  constructor(
    private readonly listings: SellerListingsService,
    private readonly mine: MyListingsService,
  ) {}

  @Post()
  @PerUserLimit('perUserListing')
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 30 listings a minute from one account (`Retry-After`); or the ISBN never looked up could not be, the account\'s own Open Library share spent this minute (story 15-07): retry in a minute, nothing written' })
  @ApiCreatedResponse({ type: SellerListingDto, description: 'PUBLISHED (public at once) or DRAFT' })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description:
      'VALIDATION_FAILED, `details` naming each field: `book.title` and `book.author` required, `book.*` within their bounds, price 100–500 000 whole, quantity 1–999, description ≤ 500 characters, reference ≤ 40, no hidden character, `photoUploadIds` at most 6 distinct uuids; an unknown field (`storeId`, `status`, `editionId`…). ISBN_INVALID: `book.isbn` is no ISBN-10 or ISBN-13. PHOTO_REQUIRED: published without a photo, whatever the condition (story 04-07). PHOTO_NOT_AVAILABLE: a photo unknown, another shop’s, not ready, removed, older than 23 h or on a listing already. MAIN_PHOTO_NOT_IN_PHOTOS: `mainUploadId` not among the copy’s photos (story 15-02).',
  })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description:
      'ISBN_OTHER_BOOK: `book.isbn` is a book Binah knows under another title or author, `details.edition` naming it; nothing written. REFERENCE_DECIDED: races lost on every run (another shop wrote the same book at that instant): search it again',
  })
  @ApiHeader({ name: 'accept-language', required: false, description: "The page's language (fr or en): the description's, when the account has none (story 12-04)" })
  create(@CurrentUser() user: SessionUser, @Body() dto: CreateListingDto, @Headers('accept-language') acceptLanguage?: string): Promise<SellerListingDto> {
    return this.listings.create(user, dto, acceptLanguage);
  }

  @Get('shop')
  @ApiOkResponse({ type: ListingShopDto, description: 'The shop the copies go to, as the preview names it' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  async shop(@CurrentUser() user: SessionUser): Promise<ListingShopDto> {
    const { slug, name } = await this.listings.shop(user);
    return { slug, name };
  }

  @Get()
  @ApiOkResponse({ type: MyListingsDto, description: '« Mes livres »: every copy of the caller\'s shop, newest first, with where it stands' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NO_SHOP })
  async list(@CurrentUser() user: SessionUser): Promise<MyListingsDto> {
    return { items: await this.mine.list(user) };
  }

  @Get(':id')
  @ApiOkResponse({ type: MyListingDto, description: 'One copy of the caller\'s shop, for its edit view' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NO_SHOP })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_YOURS })
  one(@CurrentUser() user: SessionUser, @Param('id', listingIdPipe) id: string): Promise<MyListingDto> {
    return this.mine.one(user, id);
  }

  @Patch(':id')
  @ApiOkResponse({ type: MyListingDto, description: 'Changed; a published copy\'s change is public at once' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: the ISBN never looked up could not be, the account\'s own Open Library share spent this minute (story 15-07): retry in a minute, nothing written' })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description:
      'VALIDATION_FAILED: the rules of `POST` (`details` naming each field; `quantity`, `status` or any unknown field refused). ISBN_INVALID: `book.isbn` is no ISBN. PHOTO_REQUIRED: a published copy left without a photo, whatever its condition; a copy published before story 04-07 without one is asked for one at its next save. PHOTO_NOT_AVAILABLE: a new photo unknown, another shop\'s, not ready or on a listing already. MAIN_PHOTO_NOT_IN_PHOTOS: `mainUploadId` not among the copy’s photos (story 15-02).',
  })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_YOURS })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description:
      'ISBN_OTHER_BOOK: `book.isbn` is another book (`details.edition` naming it); an edition the shop made, holding this copy alone, gives its ISBN up instead and the copy moves. BOOK_SHARED: another `book.language` or `book.rayon` asked for a work other copies (or the catalogue) share, `details` naming the field; a work this copy holds alone takes them, except a language a source or the owner gave (kept, story 15-07). REFERENCE_DECIDED: the copy changed meanwhile (another edit of it)',
  })
  @ApiHeader({ name: 'accept-language', required: false, description: "The page's language (fr or en): the description's, when the account has none (story 12-04)" })
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', listingIdPipe) id: string,
    @Body() dto: UpdateListingDto,
    @Headers('accept-language') acceptLanguage?: string,
  ): Promise<MyListingDto> {
    return this.mine.update(user, id, dto, acceptLanguage);
  }

  @Post(':id/withdraw')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: MyListingDto, description: '« Retirer »: WITHDRAWN, in no reader answer' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_YOURS })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'NOT_PUBLISHED: a draft, or withdrawn already' })
  withdraw(@CurrentUser() user: SessionUser, @Param('id', listingIdPipe) id: string): Promise<MyListingDto> {
    return this.mine.withdraw(user, id);
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: MyListingDto, description: '« Publier » a draft, « Remettre en ligne » a withdrawn copy: PUBLISHED, public at once (no book sheet is reviewed, story 04-08)' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'PHOTO_REQUIRED: a copy without a photo, whatever its condition (story 04-07)' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_YOURS })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description: 'ALREADY_PUBLISHED',
  })
  publish(@CurrentUser() user: SessionUser, @Param('id', listingIdPipe) id: string): Promise<MyListingDto> {
    return this.mine.publish(user, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'The draft is gone, its photos destroyed; the work and edition a shop made for it alone go with it' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_YOURS })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'LISTING_NOT_DELETABLE: published once (published, withdrawn, or back to draft): withdraw it instead. STOCK_HISTORY_KEPT: its stock was corrected (story 05-01), its history is kept. REFERENCE_DECIDED: the copy changed meanwhile (an edit moved it)' })
  remove(@CurrentUser() user: SessionUser, @Param('id', listingIdPipe) id: string): Promise<void> {
    return this.mine.remove(user, id);
  }
}
