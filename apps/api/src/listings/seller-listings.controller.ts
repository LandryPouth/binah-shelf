import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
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
  @ApiCreatedResponse({ type: SellerListingDto, description: 'PUBLISHED (public at once) or DRAFT' })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description:
      'VALIDATION_FAILED, `details` naming each field: price 100–500 000 whole, quantity 1–99, defects required for ACCEPTABLE and ≤ 500 characters, reference ≤ 40, no hidden character, `photoUploadIds` at most 6 distinct uuids; an unknown field (`storeId`, `status`…). PHOTO_REQUIRED: a used copy (not NEW) published without a photo. PHOTO_NOT_AVAILABLE: a photo unknown, another shop’s, not ready, removed, older than 23 h or on a listing already',
  })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'EDITION_NOT_FOUND (unknown, or a reference the caller\'s shop may not see)' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'REFERENCE_DECIDED: the shop\'s pending reference was refused or merged away by the desk meanwhile (story 04-05)' })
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
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description:
      'VALIDATION_FAILED: the rules of `POST` (`details` naming each field; `quantity`, `status` or any unknown field refused; defects required for ACCEPTABLE). PHOTO_REQUIRED: a published used copy left without a photo. PHOTO_NOT_AVAILABLE: a new photo unknown, another shop\'s, not ready or on a listing already',
  })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: `${NOT_YOURS}; EDITION_NOT_FOUND: an edition the shop may not see` })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'EDITION_LOCKED: a copy once published keeps its edition (but a withdrawn copy of a refused reference); REFERENCE_DECIDED: its edition or the new pending one was decided meanwhile' })
  update(@CurrentUser() user: SessionUser, @Param('id', listingIdPipe) id: string, @Body() dto: UpdateListingDto): Promise<MyListingDto> {
    return this.mine.update(user, id, dto);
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
  @ApiOkResponse({ type: MyListingDto, description: '« Publier » a draft, « Remettre en ligne » a withdrawn copy: PUBLISHED (WAITING_REVIEW while its reference is pending)' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'PHOTO_REQUIRED: a used copy without a photo' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_YOURS })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description: 'ALREADY_PUBLISHED; REFERENCE_REFUSED: its reference was refused (pick another edition first); REFERENCE_DECIDED: decided by the desk meanwhile',
  })
  publish(@CurrentUser() user: SessionUser, @Param('id', listingIdPipe) id: string): Promise<MyListingDto> {
    return this.mine.publish(user, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'The draft, or the copy of a refused reference, is gone, its photos destroyed' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_YOURS })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'LISTING_NOT_DELETABLE: published once (published, withdrawn, or back to draft) and its reference not refused: withdraw it instead' })
  remove(@CurrentUser() user: SessionUser, @Param('id', listingIdPipe) id: string): Promise<void> {
    return this.mine.remove(user, id);
  }
}
