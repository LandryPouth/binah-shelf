import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags, ApiTooManyRequestsResponse, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { PerUserLimit } from '../common/throttler/user-throttler.guard.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from '../identity/public/index.js';
import { PlaceOrderDto } from './checkout.dto.js';
import { BackToCartDto, NoFieldsDto, OrderDto, OrderListDto, OrderListQueryDto } from './orders.dto.js';
import { orderChoice, OrdersService } from './orders.service.js';
import { ReaderOrdersService } from './reader-orders.service.js';

type StatusResponse = { status(code: number): unknown };

/**
 * A reader's orders (story 07-01). Every route is the signed-in buyer's own: keyed on the session
 * (`@CurrentUser`), never on a user id from the request, which the pipe refuses.
 */
@ApiTags('orders')
@Controller('orders')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
@ApiBadRequestResponse({
  type: ApiErrorDto,
  description: 'VALIDATION_FAILED: a missing key, terms not accepted, a field the mode does not take or lacks, a phone not from Cameroon (« Numéro camerounais attendu (6XX XX XX XX). »), or an unknown field (the buyer comes from the session)',
})
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly mine: ReaderOrdersService,
  ) {}

  @Get()
  @ApiOkResponse({ type: OrderListDto, description: '« Mes commandes » (story 07-05): the reader’s orders of a tab, newest first, 20 a page, the tabs’ counts; overdue unpaid orders are expired first' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'INVALID_CURSOR: a `cursor` that is not a `nextCursor`; VALIDATION_FAILED: an unknown tab or field' })
  list(@CurrentUser() user: SessionUser, @Query() query: OrderListQueryDto): Promise<OrderListDto> {
    return this.mine.list(user.id, query.status ?? 'all', query.cursor);
  }

  @Post()
  // A per-client cap below the routes' 120 a minute (review round 1): a script cannot place order
  // after order to hold a shop's stock. ORDER_IP_LIMIT lifts it for the e2e suite (one address).
  @Throttle({ default: { ttl: 60_000, limit: () => Number(process.env.ORDER_IP_LIMIT) || 20 } })
  // Per account (story 14-03): 5 attempts a minute and 20 an hour, whatever the address; refused
  // attempts count too (a bot probing which copies are left).
  @PerUserLimit('perUserOrderMinute', 'perUserOrderHour')
  @ApiTooManyRequestsResponse({
    type: ApiErrorDto,
    description: 'RATE_LIMITED (`Retry-After`): more than 20 orders a minute from one client, or more than 5 attempts a minute or 20 an hour from one account; nothing written',
  })
  @ApiCreatedResponse({ type: OrderDto, description: 'Created from the cart, awaiting payment, its copies held 15 minutes; the cart is emptied' })
  @ApiOkResponse({ type: OrderDto, description: 'This key already made this order: the same one, nothing new' })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description:
      'CART_EMPTY; COPIES_UNAVAILABLE (`details.listingIds`); TOO_MANY_PENDING_ORDERS (3 orders already await payment with live holds); SHOP_PAUSED (`details.until`); HANDOVER_CHANGED: the zone, fee, district, slot or saved address no longer matches the shop’s options (`details.options`, as `GET /v1/checkout`): nothing written, the cart kept; CART_CHANGED: the books total now (a line or a price changed since the page) is not `booksXaf`, or the lines and their copies’ languages are not those of `cartKey` (`details.booksXaf`): nothing written, the cart kept; SERVICE_FEE_CHANGED (story 08-03): the service fee at the rates of now is not `serviceFeeXaf` (`details.serviceFeeXaf`): nothing written, the cart kept',
  })
  async create(
    @CurrentUser() user: SessionUser,
    @Query() _query: NoFieldsDto,
    @Body() body: PlaceOrderDto,
    @Res({ passthrough: true }) res: StatusResponse,
  ): Promise<OrderDto> {
    const { idempotencyKey, acceptTerms: _accepted, ...choice } = body;
    const { outcome, order } = await this.orders.create(user.id, idempotencyKey.toLowerCase(), orderChoice(choice));
    res.status(outcome === 'created' ? HttpStatus.CREATED : HttpStatus.OK);
    return order;
  }

  @Get(':ref')
  @ApiOkResponse({ type: OrderDto })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: "ORDER_NOT_FOUND: unknown, or another reader's" })
  read(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Query() _query: NoFieldsDto): Promise<OrderDto> {
    return this.orders.read(user.id, ref.toUpperCase());
  }

  @Post(':ref/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: OrderDto, description: 'Cancelled (story 07-05): its holds released, its copies back on the shelf; already cancelled: the same answer' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: "ORDER_NOT_FOUND: unknown, or another reader's" })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'ORDER_NOT_CANCELLABLE: no longer awaiting payment (paid, or its 15 minutes over: it expired); ORDER_PAYMENT_UNDER_WAY: a payment is asked, unknown or received' })
  cancel(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Query() _query: NoFieldsDto, @Body() _body: NoFieldsDto): Promise<OrderDto> {
    return this.mine.cancel(user.id, ref.toUpperCase());
  }

  @Post(':ref/handover-code/renew')
  @HttpCode(HttpStatus.OK)
  // Per account (story 14-03 limits, story 09-03): 10 a minute, whatever the order.
  @PerUserLimit('perUserHandoverRenew')
  @ApiOkResponse({
    type: OrderDto,
    description: '« Obtenir un nouveau code » (story 09-03): the order with its new `handoverCode`; the old one no longer hands over, the lock and the block are cleared',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: "ORDER_NOT_FOUND: unknown, or another reader's" })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'ORDER_NOT_READY: not waiting for its handover; HANDOVER_CODE_RENEW_LIMIT: 3 new codes already asked (nothing changes)' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED (`Retry-After`): more than 10 new codes a minute from one account' })
  renewHandoverCode(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Query() _query: NoFieldsDto, @Body() _body: NoFieldsDto): Promise<OrderDto> {
    return this.mine.renewHandoverCode(user.id, ref.toUpperCase());
  }

  @Post(':ref/back-to-cart')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: BackToCartDto, description: '« Remettre dans le panier » (story 07-05): the copies still available are in the cart, each up to what is available; the others are named' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: "ORDER_NOT_FOUND: unknown, or another reader's" })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'ORDER_NOT_RESTORABLE: not expired nor cancelled; CART_OTHER_SHOP (`details.store`): the cart holds another shop’s copies; SHOP_PAUSED' })
  backToCart(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Query() _query: NoFieldsDto, @Body() _body: NoFieldsDto): Promise<BackToCartDto> {
    return this.mine.backToCart(user.id, ref.toUpperCase());
  }
}
