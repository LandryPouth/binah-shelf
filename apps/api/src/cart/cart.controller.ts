import { Body, Controller, Get, HttpStatus, Param, ParseUUIDPipe, type PipeTransform, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from '../identity/public/index.js';
import { CartDto, NoFieldsDto, PutCartItemDto } from './cart.dto.js';
import { CartService } from './cart.service.js';

/** A listing id that is not a UUID: the same answer as an unknown one. */
const uuid = new ParseUUIDPipe({
  exceptionFactory: () => new ApiError(HttpStatus.NOT_FOUND, 'LISTING_NOT_FOUND', 'Cet exemplaire est introuvable.'),
});
/** Ids as Postgres writes them (lower case). */
const lowerCase: PipeTransform<string, string> = { transform: (value) => value.toLowerCase() };

/**
 * The reader's cart (story 07-01). Every route is the signed-in reader's own: keyed on the session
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

  @Put('items/:listingId')
  @ApiOkResponse({ type: CartDto, description: 'The line is set (added if new); the cart as it now is' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'LISTING_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'CART_OTHER_SHOP: the cart holds another shop\'s copies; COPY_UNAVAILABLE: not for sale, or fewer available than asked; SHOP_PAUSED: the shop paused its orders today (story 07-03)' })
  async put(
    @CurrentUser() user: SessionUser,
    @Param('listingId', uuid, lowerCase) listingId: string,
    @Query() _query: NoFieldsDto,
    @Body() body: PutCartItemDto,
  ): Promise<CartDto> {
    await this.cart.put(user.id, listingId, body.quantity);
    return this.cart.read(user.id);
  }
}
