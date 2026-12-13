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
 * a seller of an approved shop: the book's live titles in that language, then catalogue books in
 * that language by the same author. The same answer for every shop.
 */
@ApiTags('seller')
@Roles('SELLER')
@Controller('seller/books')
export class SellerBooksController {
  constructor(private readonly prisma: PrismaService) {}

  @Get(':id/title-suggestions')
  @ApiOkResponse({ type: TitleSuggestionsDto, description: 'Empty for an unknown book' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: `language` missing or not ISO 639-1, or an id that is not a UUID' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  async suggestions(
    @CurrentUser() user: SessionUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: TitleSuggestionsQueryDto,
  ): Promise<TitleSuggestionsDto> {
    return this.prisma.$transaction(async (tx) => {
      await ownApprovedShop(tx, user.id);
      return { items: await titleSuggestions(tx, id, query.language) };
    });
  }
}
