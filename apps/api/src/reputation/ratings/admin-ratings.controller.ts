import { Body, Controller, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBadRequestResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../../identity/public/index.js';
import { HiddenRatingDto, HideRatingDto } from './ratings.dto.js';
import { ratingNotFound, RatingsService } from './ratings.service.js';

const ratingId = new ParseUUIDPipe({ exceptionFactory: () => ratingNotFound() });

/** « Masquer » (story 18-04): the owner takes a comment off the public pages, its stars staying. */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/ratings')
export class AdminRatingsController {
  constructor(private readonly ratings: RatingsService) {}

  @Post(':id/hide')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: HiddenRatingDto, description: 'Hidden, journaled with the reason; already hidden: the same answer, no second line' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: a reason of 5 to 300 characters' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'RATING_NOT_FOUND: no published comment of this id' })
  hide(@Param('id', ratingId) id: string, @Body() body: HideRatingDto, @CurrentUser() admin: SessionUser): Promise<HiddenRatingDto> {
    return this.ratings.hide(admin.id, id.toLowerCase(), body.reason);
  }
}
