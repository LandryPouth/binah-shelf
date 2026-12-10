import { Body, Controller, Get, HttpStatus, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from '../identity/public/index.js';
import { CreateOrderDto, NoFieldsDto, OrderDto } from './orders.dto.js';
import { OrdersService } from './orders.service.js';

type StatusResponse = { status(code: number): unknown };

/**
 * A reader's orders (story 07-01). Every route is the signed-in buyer's own: keyed on the session
 * (`@CurrentUser`), never on a user id from the request, which the pipe refuses.
 */
@ApiTags('orders')
@Controller('orders')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
@ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: a missing key, or an unknown field (the buyer comes from the session)' })
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  @ApiCreatedResponse({ type: OrderDto, description: 'Created from the cart, awaiting payment, its copies held 15 minutes; the cart is emptied' })
  @ApiOkResponse({ type: OrderDto, description: 'This key already made this order: the same one, nothing new' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'CART_EMPTY; COPIES_UNAVAILABLE (`details.listingIds`): nothing written, the cart kept' })
  async create(
    @CurrentUser() user: SessionUser,
    @Query() _query: NoFieldsDto,
    @Body() body: CreateOrderDto,
    @Res({ passthrough: true }) res: StatusResponse,
  ): Promise<OrderDto> {
    const { outcome, order } = await this.orders.create(user.id, body.idempotencyKey.toLowerCase());
    res.status(outcome === 'created' ? HttpStatus.CREATED : HttpStatus.OK);
    return order;
  }

  @Get(':ref')
  @ApiOkResponse({ type: OrderDto })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: "ORDER_NOT_FOUND: unknown, or another reader's" })
  read(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Query() _query: NoFieldsDto): Promise<OrderDto> {
    return this.orders.read(user.id, ref.toUpperCase());
  }
}
