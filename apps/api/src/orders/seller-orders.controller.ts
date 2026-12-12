import { Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiConflictResponse, ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { NoFieldsDto } from './orders.dto.js';
import { SellerOrderCountsDto, SellerOrderRowDto, SellerOrdersDto } from './seller-orders.dto.js';
import { SellerOrdersService } from './seller-orders.service.js';

/**
 * « Vos colis » (story 07-06): the caller's own approved shop's paid orders, and « Accepter ».
 * No shop id anywhere: the shop comes from the session. No route here, nor anywhere, marks an
 * order paid (rule A4: only the payment provider does, epic 08).
 */
@ApiTags('seller')
@Roles('SELLER')
@Controller('seller/orders')
@ApiForbiddenResponse({ type: ApiErrorDto, description: 'FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved' })
export class SellerOrdersController {
  constructor(private readonly orders: SellerOrdersService) {}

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

  @Post(':ref/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: SellerOrderRowDto, description: 'Accepted (or already was): now « À préparer »' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'ORDER_NOT_FOUND: unknown, another shop’s, or not paid (its existence is not said)' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'ORDER_NOT_ACCEPTABLE: past « À préparer » (ready for handover)' })
  accept(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Query() _query: NoFieldsDto): Promise<SellerOrderRowDto> {
    return this.orders.accept(user.id, ref.toUpperCase());
  }
}
