import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ApiErrorDto } from '../../common/errors/api-error.js';
import { PerUserLimit } from '../../common/throttler/user-throttler.guard.js';
import { CurrentUser, Roles, type SessionUser } from '../../identity/public/index.js';
import { OrderRatingDto, RatingsPageQueryDto, ReplyRatingDto, SellerRatingDto, SellerRatingsDto, SendReaderRatingDto } from './ratings.dto.js';
import { ratingNotFound, RatingsService } from './ratings.service.js';
import { StoreRatingsService } from './store-ratings.service.js';

/** An id that is not a UUID names no rating. */
const ratingId = new ParseUUIDPipe({ exceptionFactory: () => ratingNotFound() });

/**
 * The shop's side of the blind ratings (story 18-04): the owner of the order's shop only — its
 * approved shop for a write, its suspended one still reads. Writes count in `perUserRating`.
 */
@ApiTags('seller')
@Roles('SELLER')
@Controller('seller')
@ApiForbiddenResponse({ type: ApiErrorDto, description: 'FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved' })
export class SellerRatingsController {
  constructor(
    private readonly ratings: RatingsService,
    private readonly stores: StoreRatingsService,
  ) {}

  @Get('orders/:ref/rating')
  @ApiOkResponse({ type: OrderRatingDto, description: 'The shop’s own rating of the reader, and whether one may still be sent' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'ORDER_NOT_FOUND: unknown, another shop’s, or not paid' })
  read(@CurrentUser() user: SessionUser, @Param('ref') ref: string): Promise<OrderRatingDto> {
    return this.ratings.shopView(user.id, ref.toUpperCase());
  }

  @Post('orders/:ref/rating')
  @PerUserLimit('perUserRating')
  @ApiCreatedResponse({ type: OrderRatingDto, description: 'Sent, final; public at once when the reader has already rated' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: at least one of the shop’s tags, nothing else' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'ORDER_NOT_FOUND: unknown, another shop’s, or not paid' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'RATING_OWN_SHOP; RATING_WINDOW_CLOSED: not handed over, more than 7 days ago, or the reader’s account is gone; RATING_ALREADY_SENT' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'TOO_MANY_REQUESTS' })
  rate(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Body() body: SendReaderRatingDto): Promise<OrderRatingDto> {
    return this.ratings.rateReader(user.id, ref.toUpperCase(), body.tags);
  }

  @Get('ratings')
  @ApiOkResponse({ type: SellerRatingsDto, description: 'What the shop’s public page says, each comment with its order’s ref' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: an unknown cursor' })
  list(@CurrentUser() user: SessionUser, @Query() query: RatingsPageQueryDto): Promise<SellerRatingsDto> {
    return this.stores.sellerRatings(user.id, query.cursor);
  }

  @Post('ratings/:id/reply')
  @PerUserLimit('perUserRating')
  @ApiCreatedResponse({ type: SellerRatingDto, description: 'The shop’s one answer, public' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: 1 to 500 characters without contact details nor HTML' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'RATING_NOT_FOUND: unknown, another shop’s, without a comment, not published or hidden' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'RATING_ALREADY_ANSWERED' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'TOO_MANY_REQUESTS' })
  async reply(@CurrentUser() user: SessionUser, @Param('id', ratingId) id: string, @Body() body: ReplyRatingDto): Promise<SellerRatingDto> {
    const { storeId } = await this.ratings.reply(user.id, id.toLowerCase(), body.text);
    return this.stores.sellerRating(storeId, id.toLowerCase());
  }
}
