import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from '../identity/public/index.js';
import { CheckoutDto } from './checkout.dto.js';
import { CheckoutService } from './checkout.service.js';
import { NoFieldsDto } from './orders.dto.js';

/**
 * The checkout (story 07-04): the reader's cart, how its shop hands books over now, and the
 * reader's own saved addresses. Keyed on the session, never on an id from the request. An address
 * is saved by the order that uses it (`POST /v1/orders`): no route of its own here.
 */
@ApiTags('orders')
@Controller('checkout')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  @Get()
  @ApiOkResponse({ type: CheckoutDto })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: any query field (the reader comes from the session)' })
  read(@CurrentUser() user: SessionUser, @Query() _query: NoFieldsDto): Promise<CheckoutDto> {
    return this.checkout.read(user.id);
  }
}
