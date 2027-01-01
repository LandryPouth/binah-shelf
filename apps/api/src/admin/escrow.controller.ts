import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../identity/public/index.js';
import { LateOrderCountDto, LateOrderListDto, LateOrders } from '../payments/public/index.js';

/** The money held that waits on the owner (story 08-13): the orders paid 7 days ago and not handed over. Read only. */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/escrow')
export class AdminEscrowController {
  constructor(private readonly late: LateOrders) {}

  @Get('late')
  @ApiOkResponse({ type: LateOrderListDto, description: 'The paid orders not handed over after 7 days, with the money held for each' })
  list(): Promise<LateOrderListDto> {
    return this.late.list();
  }

  @Get('late/count')
  @ApiOkResponse({ type: LateOrderCountDto, description: 'The same orders, counted: the desk\'s « N commandes payées, pas encore remises »' })
  count(): Promise<LateOrderCountDto> {
    return this.late.count();
  }
}
