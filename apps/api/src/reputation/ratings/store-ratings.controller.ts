import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../../common/errors/api-error.js';
import { RatingsPageQueryDto, StoreRatingsDto } from './ratings.dto.js';
import { StoreRatingsService } from './store-ratings.service.js';

/** A shop's published ratings (story 18-04): public, throttled as every route; an approved shop's only. */
@ApiTags('stores')
@Controller('stores')
export class StoreRatingsController {
  constructor(private readonly ratings: StoreRatingsService) {}

  @Get(':slug/ratings')
  @ApiOkResponse({ type: StoreRatingsDto, description: 'Comments; the mean and tags from 3 readers' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: an unknown cursor' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'STORE_NOT_FOUND: unknown, or not approved' })
  list(@Param('slug') slug: string, @Query() query: RatingsPageQueryDto): Promise<StoreRatingsDto> {
    return this.ratings.publicRatings(slug, query.cursor);
  }
}
