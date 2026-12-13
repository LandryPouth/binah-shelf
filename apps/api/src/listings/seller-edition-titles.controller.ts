import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiForbiddenResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { TitleSuggestionsDto, TitleSuggestionsQueryDto, titleSuggestions } from '../catalog/public/index.js';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedShop } from '../shops/public/index.js';
import { NOT_APPROVED } from './seller-listings.controller.js';

/**
 * The titles the form offers under « Ce livre existe aussi en … sous le titre… » (story 15-03), for
 * a seller of an approved shop: for the book of an edition (the one a suggestion tapped, or the
 * copy's in « Mes livres »: the form knows editions, not books), its live titles in that language,
 * then catalogue books in that language by the same author. The same answer for every shop.
 */
@ApiTags('seller')
@Roles('SELLER')
@Controller('seller/editions')
export class SellerEditionTitlesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get(':id/title-suggestions')
  @ApiOkResponse({ type: TitleSuggestionsDto, description: 'Empty for an unknown edition' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: `language` missing or not ISO 639-1, or an id that is not a UUID' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  async suggestions(
    @CurrentUser() user: SessionUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: TitleSuggestionsQueryDto,
  ): Promise<TitleSuggestionsDto> {
    return this.prisma.$transaction(async (tx) => {
      await ownApprovedShop(tx, user.id);
      const edition = await tx.bookEdition.findUnique({ where: { id }, select: { bookId: true } });
      return { items: edition ? await titleSuggestions(tx, edition.bookId, query.language) : [] };
    });
  }
}
