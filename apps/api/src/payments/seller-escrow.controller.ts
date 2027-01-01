import { Controller, Get, Param } from '@nestjs/common';
import { ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { OrderEscrowViewDto } from './escrow.dto.js';
import { EscrowViews } from './escrow-view.service.js';

/** The shop's side of the money held (story 08-13): where the money of one of its orders stands. */
@ApiTags('seller')
@Roles('SELLER')
@Controller('seller/orders')
@ApiForbiddenResponse({ type: ApiErrorDto, description: 'FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved' })
export class SellerEscrowController {
  constructor(private readonly views: EscrowViews) {}

  @Get(':ref/escrow')
  @ApiOkResponse({ type: OrderEscrowViewDto, description: 'As the reader’s route; a suspended shop still reads' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'ORDER_NOT_FOUND: unknown, another shop’s, or not paid' })
  read(@CurrentUser() user: SessionUser, @Param('ref') ref: string): Promise<OrderEscrowViewDto> {
    return this.views.forShop(user.id, ref.toUpperCase());
  }
}
