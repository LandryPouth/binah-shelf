import { Body, Controller, Delete, Get, Headers, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../../common/errors/api-error.js';
import { PerUserLimit } from '../../common/throttler/user-throttler.guard.js';
import { CurrentUser, Roles, type SessionUser } from '../../identity/public/index.js';
import { MyListingDto } from '../seller-listings.dto.js';
import { DraftChangedDetailsDto, DraftDto, DraftIncompleteDetailsDto, DraftsDto, SaveDraftDto } from './drafts.dto.js';
import { DraftsService } from './drafts.service.js';

/** An id that is not a UUID names no draft. */
const draftIdPipe = new ParseUUIDPipe({
  exceptionFactory: () => new ApiError(HttpStatus.NOT_FOUND, 'DRAFT_NOT_FOUND', 'Ce brouillon est introuvable dans votre boutique.'),
});
const listingIdPipe = new ParseUUIDPipe({
  exceptionFactory: () => new ApiError(HttpStatus.NOT_FOUND, 'LISTING_NOT_FOUND', 'Ce livre est introuvable dans votre boutique.'),
});

const NOT_YOURS = 'DRAFT_NOT_FOUND: unknown, or another shop\'s draft (its existence is not said)';
const NOT_APPROVED = 'FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved';
const NO_SHOP = 'FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop (one whose approval was taken away still saves its drafts)';

/**
 * The studio (story 15-06): one draft per copy being written, new or changed, saved as typed and
 * published in one step. Only the caller's own shop; no shop id anywhere.
 */
@ApiTags('seller')
@Roles('SELLER')
@ApiExtraModels(DraftChangedDetailsDto, DraftIncompleteDetailsDto)
@Controller('seller')
export class DraftsController {
  constructor(private readonly drafts: DraftsService) {}

  @Post('drafts')
  @PerUserLimit('perUserListing')
  @ApiCreatedResponse({ type: DraftDto, description: '« Ajouter un livre »: an empty draft of a new copy, private to the shop' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'DRAFT_LIMIT: the shop already holds 100 open drafts' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: counted with the listing creations (`perUserListing`)' })
  create(@CurrentUser() user: SessionUser): Promise<DraftDto> {
    return this.drafts.create(user);
  }

  @Get('drafts')
  @ApiOkResponse({ type: DraftsDto, description: '« À compléter »: the shop\'s open drafts, last saved first' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NO_SHOP })
  async list(@CurrentUser() user: SessionUser): Promise<DraftsDto> {
    return { items: await this.drafts.list(user) };
  }

  @Post('listings/:id/draft')
  @PerUserLimit('perUserListing')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: DraftDto, description: '« Modifier »: the copy\'s open draft, else a new one filled with the copy; the copy is untouched until « Publier »' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'LISTING_NOT_FOUND: unknown, or another shop\'s copy' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'DRAFT_LIMIT: the shop already holds 100 open drafts. LISTING_REMOVED: the owner removed the copy (story 10-04)' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: counted with the listing creations (`perUserListing`)' })
  openForListing(@CurrentUser() user: SessionUser, @Param('id', listingIdPipe) id: string): Promise<DraftDto> {
    return this.drafts.openForListing(user, id);
  }

  @Get('drafts/:id')
  @ApiOkResponse({ type: DraftDto })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NO_SHOP })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_YOURS })
  one(@CurrentUser() user: SessionUser, @Param('id', draftIdPipe) id: string): Promise<DraftDto> {
    return this.drafts.one(user, id);
  }

  @Patch('drafts/:id')
  @PerUserLimit('perUserDraftSave')
  @ApiOkResponse({ type: DraftDto, description: 'Saved, half filled allowed: the next revision, `missing` and the fields\' `errors`' })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'VALIDATION_FAILED: a field of another type or past what a draft stores (an unknown field too). PHOTO_NOT_AVAILABLE: a new photo unknown, another shop\'s, not ready, old, on a listing or in another draft. MAIN_PHOTO_NOT_IN_PHOTOS',
  })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NO_SHOP })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_YOURS })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'DRAFT_CHANGED: saved meanwhile from elsewhere; `details.draft` is the draft as it now is (DraftChangedDetailsDto). LISTING_REMOVED: a change of a copy the owner removed (story 10-04), nothing saved' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 120 saves a minute from one account (`perUserDraftSave`)' })
  save(@CurrentUser() user: SessionUser, @Param('id', draftIdPipe) id: string, @Body() dto: SaveDraftDto): Promise<DraftDto> {
    return this.drafts.save(user, id, dto);
  }

  @Post('drafts/:id/publish')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: MyListingDto, description: 'Published: a new copy created, or the copy changed (and published when it was a draft or withdrawn); the draft is gone' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'The create or update refusals (ISBN_INVALID, PHOTO_NOT_AVAILABLE, ALIAS_SAME_AS_TITLE…)' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_YOURS })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description:
      'DRAFT_INCOMPLETE: `details.missing` lists what is still missing (DraftIncompleteDetailsDto), nothing written. DRAFT_CHANGED: saved meanwhile with another ISBN the lookup before the publish never asked about, `details.draft` the draft as it now is (story 15-07), nothing written. LISTING_RESERVED: a change of edition while the copy is held in a checkout. ISBN_OTHER_BOOK, BOOK_SHARED, REFERENCE_DECIDED: as a create or an update. LISTING_REMOVED: a change of a copy the owner removed (story 10-04), nothing written, the draft kept',
  })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: the ISBN never looked up could not be, the account\'s own Open Library share spent this minute (story 15-07): retry in a minute, nothing written' })
  @ApiHeader({ name: 'accept-language', required: false, description: "The page's language (fr or en): the description's, when the account has none (story 12-04)" })
  publish(@CurrentUser() user: SessionUser, @Param('id', draftIdPipe) id: string, @Headers('accept-language') acceptLanguage?: string): Promise<MyListingDto> {
    return this.drafts.publish(user, id, acceptLanguage);
  }

  @Delete('drafts/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: '« Abandonner les modifications » (the copy is untouched) or « Supprimer le brouillon »: gone, the photos it alone held destroyed' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NO_SHOP })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_YOURS })
  remove(@CurrentUser() user: SessionUser, @Param('id', draftIdPipe) id: string): Promise<void> {
    return this.drafts.remove(user, id);
  }
}
