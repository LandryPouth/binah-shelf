import { Controller, Get, Param } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { Roles } from '../identity/public/index.js';
import { OrderRefundsDto, RefundViews } from '../payments/public/index.js';

/** What was refunded on an order, for the owner reading its dispute (story 08-07). Read only. */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/orders')
export class AdminRefundsController {
  constructor(private readonly views: RefundViews) {}

  @Get(':ref/refunds')
  @ApiOkResponse({ type: OrderRefundsDto, description: 'As the reader’s route, for any order; never a number' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'ORDER_NOT_FOUND' })
  read(@Param('ref') ref: string): Promise<OrderRefundsDto> {
    return this.views.forOwner(ref.toUpperCase());
  }
}
