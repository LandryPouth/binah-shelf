import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiErrorDto } from '../../common/errors/api-error.js';
import { PerUserLimit } from '../../common/throttler/user-throttler.guard.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from '../../identity/public/index.js';
import { OrderRatingDto, ReceivedTagsDto, SendShopRatingDto } from './ratings.dto.js';
import { RatingsService } from './ratings.service.js';
import { StoreRatingsService } from './store-ratings.service.js';

/**
 * The reader's side of the blind ratings (story 18-04): the order's buyer only; anyone else gets the
 * 404 of an unknown order. Sending counts in `perUserRating` (20 an hour).
 */
@ApiTags('ratings')
@Controller()
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
export class RatingsController {
  constructor(
    private readonly ratings: RatingsService,
    private readonly stores: StoreRatingsService,
  ) {}

  @Get('orders/:ref/rating')
  @ApiOkResponse({ type: OrderRatingDto, description: 'The reader’s own rating of the shop, and whether one may still be sent' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: "ORDER_NOT_FOUND: unknown, another reader's, or not paid" })
  read(@CurrentUser() user: SessionUser, @Param('ref') ref: string): Promise<OrderRatingDto> {
    return this.ratings.readerView(user.id, ref.toUpperCase());
  }

  @Post('orders/:ref/rating')
  @PerUserLimit('perUserRating')
  @ApiCreatedResponse({ type: OrderRatingDto, description: 'Sent, final; public at once when the shop has already rated' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: 1 to 5 stars, the reader’s tags, a comment of 500 characters at most without contact details nor HTML' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: "ORDER_NOT_FOUND: unknown, another reader's, or not paid" })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'RATING_OWN_SHOP; RATING_WINDOW_CLOSED: not handed over, or more than 7 days ago; RATING_ALREADY_SENT' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'TOO_MANY_REQUESTS' })
  rate(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Body() body: SendShopRatingDto): Promise<OrderRatingDto> {
    return this.ratings.rateShop(user.id, ref.toUpperCase(), body);
  }

  @Get('me/ratings/received')
  @ApiOkResponse({ type: ReceivedTagsDto, description: 'The tags shops gave the caller, from 3 shops on; read by the caller only' })
  received(@CurrentUser() user: SessionUser): Promise<ReceivedTagsDto> {
    return this.stores.received(user.id);
  }
}
