import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { MoneyOutDto, PayoutDesk, RestartMoneyOutDto } from '../payments/public/index.js';

/** The gate of the money going out, on the desk (story 08-19): whether it is stopped, and the owner's restart. */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/money-out')
export class AdminMoneyOutController {
  constructor(private readonly desk: PayoutDesk) {}

  @Get()
  @ApiOkResponse({ type: MoneyOutDto })
  read(): Promise<MoneyOutDto> {
    return this.desk.moneyOut();
  }

  @Post('restart')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: MoneyOutDto, description: 'The gate after: open; already open, the same, nothing written' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: the reason not 10 to 300 characters, or no `stopId`' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'STOP_CHANGED: a newer cause since the one shown; nothing restarts' })
  restart(@Body() body: RestartMoneyOutDto, @CurrentUser() admin: SessionUser): Promise<MoneyOutDto> {
    return this.desk.restart(admin.id, body.reason, body.stopId);
  }
}
