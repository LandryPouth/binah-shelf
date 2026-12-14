import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { PerUserLimit } from '../common/throttler/user-throttler.guard.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { NoFieldsDto } from './orders.dto.js';
import { HandOverDto, PickItemDto, SellerParcelDto } from './seller-parcel.dto.js';
import { itemNotFound, SellerParcelService } from './seller-parcel.service.js';
import { SellerOrderCountsDto, SellerOrderRowDto, SellerOrdersDto } from './seller-orders.dto.js';
import { SellerOrdersService } from './seller-orders.service.js';

/** An order line id that is not a UUID: the same answer as an unknown one. */
const itemId = new ParseUUIDPipe({ exceptionFactory: itemNotFound });

/**
 * « Vos colis » (story 07-06): the caller's own approved shop's paid orders, and « Accepter »; one
 * parcel, its checklist and « Colis prêt » (story 07-07); « Valider la remise » with the reader's
 * code (story 09-01), the shop's only way to hand an order over; the owner's handover by hand
 * (story 09-03) is the admin desk's, in `OwnerHandover`. No route here carries the code. The
 * parcel's `GET :ref` comes after `count` so that path stays the count's.
 * No shop id anywhere: the shop comes from the session. No route here, nor anywhere, marks an
 * order paid (rule A4: only the payment provider does, epic 08).
 */
@ApiTags('seller')
@Roles('SELLER')
@Controller('seller/orders')
@ApiForbiddenResponse({ type: ApiErrorDto, description: 'FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved' })
export class SellerOrdersController {
  constructor(
    private readonly orders: SellerOrdersService,
    private readonly parcels: SellerParcelService,
  ) {}

  @Get()
  @ApiOkResponse({ type: SellerOrdersDto, description: '« À accepter » (PAID, nearest deadline first) and « À préparer » (ACCEPTED), with their counts' })
  list(@CurrentUser() user: SessionUser, @Query() _query: NoFieldsDto): Promise<SellerOrdersDto> {
    return this.orders.list(user.id);
  }

  @Get('count')
  @ApiOkResponse({ type: SellerOrderCountsDto, description: 'The « Colis » count of the seller navigation: `toAccept + toPrepare`' })
  count(@CurrentUser() user: SessionUser, @Query() _query: NoFieldsDto): Promise<SellerOrderCountsDto> {
    return this.orders.count(user.id);
  }

  @Get(':ref')
  @ApiOkResponse({ type: SellerParcelDto, description: 'The parcel (story 07-07): steps, books with the shelf note, buyer (phone only once accepted), money' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'ORDER_NOT_FOUND: unknown, another shop’s, or not paid (its existence is not said)' })
  parcel(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Query() _query: NoFieldsDto): Promise<SellerParcelDto> {
    return this.parcels.parcel(user.id, ref.toUpperCase());
  }

  @Put(':ref/items/:itemId/picked')
  @ApiOkResponse({ type: SellerParcelDto, description: 'The book is ticked (in hand) or unticked; saved per book, so every device of the owner sees it' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: `picked` is not a boolean' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'ORDER_NOT_FOUND; ORDER_ITEM_NOT_FOUND: not a book of this order' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'PARCEL_NOT_IN_PREPARATION: the order is not ACCEPTED (not yet accepted, or already ready)' })
  pick(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Param('itemId', itemId) item: string, @Body() body: PickItemDto): Promise<SellerParcelDto> {
    return this.parcels.pick(user.id, ref.toUpperCase(), item.toLowerCase(), body.picked);
  }

  @Post(':ref/ready')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: SellerParcelDto, description: '« Colis prêt »: READY_FOR_HANDOVER (or already was)' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'ORDER_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'ITEMS_NOT_PICKED: a book is not ticked; PARCEL_NOT_IN_PREPARATION: not yet accepted' })
  ready(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Query() _query: NoFieldsDto): Promise<SellerParcelDto> {
    return this.parcels.ready(user.id, ref.toUpperCase());
  }

  @Post(':ref/handover')
  @HttpCode(HttpStatus.OK)
  @PerUserLimit('perUserHandover')
  @ApiOkResponse({ type: SellerParcelDto, description: '« Valider la remise »: HANDED_OVER (or already was, with the same code)' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: `code` is not exactly four digits (never counted as a try)' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'ORDER_NOT_FOUND: unknown, another shop’s, or not paid' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'ORDER_NOT_READY: not « Colis prêt » yet; ORDER_ALREADY_HANDED_OVER: handed over, and this is not its code' })
  @ApiUnprocessableEntityResponse({ type: ApiErrorDto, description: 'HANDOVER_CODE_WRONG: not the reader’s code; `details.triesLeft` before the lock' })
  @ApiTooManyRequestsResponse({
    type: ApiErrorDto,
    description: 'HANDOVER_CODE_LOCKED: 5 wrong codes within 15 minutes, `details.until` when a try is possible again; RATE_LIMITED: the per-account limit',
  })
  @ApiResponse({
    status: HttpStatus.LOCKED,
    type: ApiErrorDto,
    description: 'HANDOVER_CODE_BLOCKED (story 09-03): the code was locked 3 times; refused, the right code too, until the reader asks a new code',
  })
  handover(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Body() body: HandOverDto): Promise<SellerParcelDto> {
    return this.parcels.handover(user.id, ref.toUpperCase(), body.code);
  }

  @Post(':ref/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: SellerOrderRowDto, description: 'Accepted (or already was): now « À préparer »' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'ORDER_NOT_FOUND: unknown, another shop’s, or not paid (its existence is not said)' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'ORDER_NOT_ACCEPTABLE: past « À préparer » (ready for handover)' })
  accept(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Query() _query: NoFieldsDto): Promise<SellerOrderRowDto> {
    return this.orders.accept(user.id, ref.toUpperCase());
  }
}
