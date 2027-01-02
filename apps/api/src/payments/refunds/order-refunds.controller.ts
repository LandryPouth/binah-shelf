import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ApiErrorDto } from '../../common/errors/api-error.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from '../../identity/public/index.js';
import { RefundViews } from './refund-views.service.js';
import { OrderRefundsDto } from './refunds.dto.js';

/** The reader's side of their refunds (story 08-07). No route starts one. */
@ApiTags('payments')
@Controller('orders/:ref/refunds')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
export class OrderRefundsController {
  constructor(private readonly views: RefundViews) {}

  @Get()
  @ApiOkResponse({ type: OrderRefundsDto, description: 'What is given back on the reader’s own order' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: "ORDER_NOT_FOUND: unknown, or another reader's" })
  read(@CurrentUser() user: SessionUser, @Param('ref') ref: string): Promise<OrderRefundsDto> {
    return this.views.forBuyer(user.id, ref.toUpperCase());
  }
}
