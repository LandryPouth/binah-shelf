import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from '../identity/public/index.js';
import { OrderEscrowViewDto } from './escrow.dto.js';
import { EscrowViews } from './escrow-view.service.js';

/** The reader's side of the money held (story 08-13): where their own order's money stands. */
@ApiTags('payments')
@Controller('orders/:ref/escrow')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
export class EscrowController {
  constructor(private readonly views: EscrowViews) {}

  @Get()
  @ApiOkResponse({ type: OrderEscrowViewDto, description: 'Held, held for a dispute or a refund due, released or refunded; no amount' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: "ORDER_NOT_FOUND: unknown, or another reader's" })
  read(@CurrentUser() user: SessionUser, @Param('ref') ref: string): Promise<OrderEscrowViewDto> {
    return this.views.forBuyer(user.id, ref.toUpperCase());
  }
}
