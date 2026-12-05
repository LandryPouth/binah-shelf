import { Body, Controller, Get, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { EditionPatchDto, PROPOSALS_PER_DAY, SellerEditionDto, SellerEditionsDto } from '../catalog/public/index.js';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { NOT_APPROVED } from './seller-listings.controller.js';
import { MyListingsService } from './my-listings.service.js';
import { EditionProposalDto, PriceRangeDto, PriceRangeQueryDto, ProposeEditionDto } from './seller-listings.dto.js';
import { SellerListingsService } from './seller-listings.service.js';

/** An id that is not a UUID names no edition. */
const editionIdPipe = new ParseUUIDPipe({
  exceptionFactory: () => new ApiError(HttpStatus.NOT_FOUND, 'EDITION_NOT_FOUND', 'Ce livre est introuvable dans le catalogue.'),
});

/**
 * « Quel livre ? » (story 04-02) and « Pas dans le catalogue ? » (story 04-04): the catalogue's
 * editions for a seller of an approved shop, a reference they propose with their copy, and its
 * correction while it waits. Always the caller's own shop; no shop id anywhere.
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
  @ApiOkResponse({ type: SellerEditionsDto, description: 'Approved editions, and the caller\'s shop\'s own pending ones (`status`)' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'INVALID_QUERY' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiServiceUnavailableResponse({ type: ApiErrorDto, description: 'SEARCH_TOO_SLOW' })
  async find(@CurrentUser() user: SessionUser, @Query('q') q: unknown): Promise<SellerEditionsDto> {
    return { items: await this.listings.findEditions(user, q) };
  }

  @Post()
  @ApiCreatedResponse({ type: EditionProposalDto })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'VALIDATION_FAILED (`details` naming each field; exactly one of `work` and `workId`); ISBN_INVALID: not an ISBN-10 or ISBN-13, or a wrong check digit',
  })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'WORK_NOT_FOUND: `workId` is not an approved work' })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description:
      'ISBN_EXISTS: `details.edition` holds this ISBN (pick it); SIMILAR_EXISTS: `details.suggestions`, up to 5 similar references (pick one, or send again with `notADuplicate: true`). Nothing is created',
  })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: `PROPOSAL_LIMIT: the shop proposed ${PROPOSALS_PER_DAY} references in the last 24 hours` })
  propose(@CurrentUser() user: SessionUser, @Body() dto: ProposeEditionDto): Promise<EditionProposalDto> {
    return this.listings.propose(user, dto);
  }

  @Patch(':id')
  @ApiOkResponse({ type: SellerEditionDto })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED; ISBN_INVALID' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: `${NOT_APPROVED}; NOT_YOUR_REFERENCE: proposed by another shop, or the catalogue's own` })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'EDITION_NOT_FOUND' })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description:
      'NOT_PENDING: already approved or refused (or the work of « une autre édition », approved); ISBN_EXISTS; ISBN_UNDER_REVIEW; SIMILAR_EXISTS: a new title or author is close to `details.suggestions` (send again with `notADuplicate: true`); REFERENCE_SHARED: another shop has a copy of it, so its ISBN, title, author and format no longer change',
  })
  correct(
    @CurrentUser() user: SessionUser,
    @Param('id', editionIdPipe) id: string,
    @Body() dto: EditionPatchDto,
  ): Promise<SellerEditionDto> {
    return this.listings.correctEdition(user, id, dto);
  }

  @Get(':id/price-range')
  @ApiOkResponse({ type: PriceRangeDto, description: '« Autres « bon état » : 2 000 – 3 500 F » (story 04-06): other shops only, 3 at least' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: `condition` missing or unknown' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'EDITION_NOT_FOUND: unknown, or one the shop may not see' })
  async priceRange(@CurrentUser() user: SessionUser, @Param('id', editionIdPipe) id: string, @Query() query: PriceRangeQueryDto): Promise<PriceRangeDto> {
    return { range: await this.mine.priceRange(user, id, query.condition) };
  }
}
