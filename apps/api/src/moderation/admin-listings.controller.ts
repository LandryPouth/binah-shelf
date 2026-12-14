import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import {
  CurrentUser,
  Roles,
  type SessionUser,
} from '../identity/public/index.js';
import { ListingModerationService } from '../listings/public/index.js';
import {
  AdminListingListDto,
  AdminListingsQueryDto,
  ListingModerationReasonDto,
  ModeratedListingDto,
} from './admin-listings.dto.js';

/** A route id that is not a UUID: the same 404 as an unknown one, in the API's shape. */
const listingId = new ParseUUIDPipe({
  exceptionFactory: () =>
    new ApiError(
      HttpStatus.NOT_FOUND,
      'LISTING_NOT_FOUND',
      'Cet exemplaire est introuvable.',
    ),
});

/**
 * The guichet's « Catalogue » (story 10-04): the copies on sale and those removed, and the owner's
 * removal and restoration of a copy, each with a reason kept in the journal.
 */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/listings')
export class AdminListingsController {
  constructor(private readonly moderation: ListingModerationService) {}

  @Get()
  @ApiOkResponse({ type: AdminListingListDto })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'VALIDATION_FAILED; INVALID_CURSOR',
  })
  async list(
    @Query() query: AdminListingsQueryDto,
  ): Promise<AdminListingListDto> {
    const { items, nextCursor } = await this.moderation.list({
      q: query.q,
      storeId: query.shop,
      status: query.status,
      cursor: query.cursor,
    });
    return {
      items: items.map((row) => ({
        ...row,
        status: row.status as AdminListingListDto['items'][number]['status'],
        removal: row.removal
          ? {
              reason: row.removal.reason,
              removedAt: row.removal.removedAt.toISOString(),
            }
          : null,
      })),
      nextCursor,
    };
  }

  @Post(':id/remove')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({
    type: ModeratedListingDto,
    description:
      'REMOVED (or already): out of every public read, its seller’s writes refused, its stock and holds untouched',
  })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'VALIDATION_FAILED: a reason of 5 to 300 characters',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'LISTING_NOT_FOUND' })
  remove(
    @Param('id', listingId) id: string,
    @Body() dto: ListingModerationReasonDto,
    @CurrentUser() admin: SessionUser,
  ): Promise<ModeratedListingDto> {
    return this.moderation.remove(id, admin.id, dto.reason);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({
    type: ModeratedListingDto,
    description:
      'Back to the status it had when removed (or unchanged when not removed)',
  })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'VALIDATION_FAILED: a reason of 5 to 300 characters',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'LISTING_NOT_FOUND' })
  restore(
    @Param('id', listingId) id: string,
    @Body() dto: ListingModerationReasonDto,
    @CurrentUser() admin: SessionUser,
  ): Promise<ModeratedListingDto> {
    return this.moderation.restore(id, admin.id, dto.reason);
  }
}
