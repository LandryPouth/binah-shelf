import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, type PipeTransform, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags, ApiTooManyRequestsResponse, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { PerUserLimit } from '../common/throttler/user-throttler.guard.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from '../identity/public/index.js';
import { CartCountDto, CartDto, NoFieldsDto, PutCartItemDto, PutCartItemQueryDto } from './cart.dto.js';
import { CartService } from './cart.service.js';

/** A listing id that is not a UUID: the same answer as an unknown one. */
const uuid = new ParseUUIDPipe({
  exceptionFactory: () => new ApiError(HttpStatus.NOT_FOUND, 'LISTING_NOT_FOUND', 'Cet exemplaire est introuvable.'),
});
/** Ids as Postgres writes them (lower case). */
const lowerCase: PipeTransform<string, string> = { transform: (value) => value.toLowerCase() };

/**
 * The reader's cart (stories 07-01, 07-02). Every route is the signed-in reader's own: keyed on the session
 * (`@CurrentUser`), never on a user id from the request, which the pipe refuses.
 */
@ApiTags('cart')
@Controller('cart')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
@ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: an unknown field was sent (the reader comes from the session)' })
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Get()
  @ApiOkResponse({ type: CartDto })
  read(@CurrentUser() user: SessionUser, @Query() _query: NoFieldsDto): Promise<CartDto> {
    return this.cart.read(user.id);
  }

  /** The navigation's bag count (story 07-02): light, no line detail. */
  @Get('count')
  @ApiOkResponse({ type: CartCountDto })
  async count(@CurrentUser() user: SessionUser, @Query() _query: NoFieldsDto): Promise<CartCountDto> {
    return { count: await this.cart.count(user.id) };
  }

  @Put('items/:listingId')
  @PerUserLimit('perUserCart')
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 30 cart writes a minute from one account (`Retry-After`)' })
  @ApiOkResponse({ type: CartDto, description: 'The line is set (added if new); the cart as it now is' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'LISTING_NOT_FOUND' })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description:
      "CART_OTHER_SHOP: the cart holds another shop's copies, `details.store` ({ slug, name } of the cart's shop, or null); COPY_UNAVAILABLE: not for sale, or none available; QUANTITY_UNAVAILABLE: fewer available than asked, `details.available`; SHOP_PAUSED: the shop paused its orders today (story 07-03)",
  })
  async put(
    @CurrentUser() user: SessionUser,
    @Param('listingId', uuid, lowerCase) listingId: string,
    @Query() query: PutCartItemQueryDto,
    @Body() body: PutCartItemDto,
  ): Promise<CartDto> {
    await this.cart.put(user.id, listingId, body.quantity, query.replace === 'true');
    return this.cart.read(user.id);
  }

  /** Removes one line (story 07-02); idempotent. The last line gone, the cart names no shop. */
  @Delete('items/:listingId')
  @PerUserLimit('perUserCart')
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 30 cart writes a minute from one account (`Retry-After`)' })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'The line is gone (or was never there)' })
  async remove(@CurrentUser() user: SessionUser, @Param('listingId', uuid, lowerCase) listingId: string, @Query() _query: NoFieldsDto): Promise<void> {
    await this.cart.remove(user.id, listingId);
  }

  /** Empties the cart (story 07-02); idempotent. */
  @Delete()
  @PerUserLimit('perUserCart')
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 30 cart writes a minute from one account (`Retry-After`)' })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'The cart is empty' })
  async clear(@CurrentUser() user: SessionUser, @Query() _query: NoFieldsDto): Promise<void> {
    await this.cart.clear(user.id);
  }
}
