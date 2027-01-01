import { Controller, Get, Param } from '@nestjs/common';
import { ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../../identity/public/index.js';
import { RefundViews } from './refund-views.service.js';
import { SellerOrderRefundsDto } from './refunds.dto.js';

/** The shop's side of the refunds of its orders (story 08-07). No route starts one. */
@ApiTags('seller')
@Roles('SELLER')
@Controller('seller/orders')
@ApiForbiddenResponse({ type: ApiErrorDto, description: 'FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved' })
export class SellerOrderRefundsController {
  constructor(private readonly views: RefundViews) {}

  @Get(':ref/refunds')
  @ApiOkResponse({ type: SellerOrderRefundsDto, description: 'What was refunded from the order’s money, and what the shop still receives; a suspended shop still reads' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'ORDER_NOT_FOUND: unknown, another shop’s, or not paid' })
  read(@CurrentUser() user: SessionUser, @Param('ref') ref: string): Promise<SellerOrderRefundsDto> {
    return this.views.forShop(user.id, ref.toUpperCase());
  }
}
