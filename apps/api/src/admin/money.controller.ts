import { Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiTags, ApiTooManyRequestsResponse } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { Roles } from '../identity/public/index.js';
import { MoneyComparedDto, MoneyView, MoneyViewDto, ShopMoneyListDto, ShopMoneyQueryDto } from '../payments/public/index.js';

/** « Argent » of the guichet (story 08-09): what is held, owed and earned, and the comparison with MMGate. No money moves here. */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/money')
export class AdminMoneyController {
  constructor(private readonly money: MoneyView) {}

  @Get()
  @ApiOkResponse({ type: MoneyViewDto, description: 'The totals, the last comparisons and what waits, all of one instant' })
  view(): Promise<MoneyViewDto> {
    return this.money.view();
  }

  @Get('shops')
  @ApiOkResponse({ type: ShopMoneyListDto, description: 'Each shop with money: those that owe first, then by what is available, 50 a page' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: `after` is not a cursor of this list' })
  shops(@Query() query: ShopMoneyQueryDto): Promise<ShopMoneyListDto> {
    return this.money.shops(query.after);
  }

  @Post('compare')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: MoneyComparedDto, description: 'One comparison by hand, telling nobody; the night’s does not move' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RECONCILIATION_TOO_SOON: one a minute for everyone; `details.retryAt` says when' })
  compare(): Promise<MoneyComparedDto> {
    return this.money.compare();
  }
}
