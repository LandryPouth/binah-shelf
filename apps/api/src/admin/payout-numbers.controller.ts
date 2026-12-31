import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { DecidedPayoutNumberDto, DecidePayoutNumberDto, OwnerPayoutNumberListDto, OwnerPayoutNumbers } from '../payments/public/index.js';

/**
 * « Versements » of the guichet (story 08-05): the payout numbers a shop could not confirm alone
 * (« Non », another holder's name, a number refused before), and the admin's decision with a
 * reason, journaled (`PAYOUT_NUMBER_DECIDED`). No money moves here.
 */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/payout-numbers')
export class AdminPayoutNumbersController {
  constructor(private readonly numbers: OwnerPayoutNumbers) {}

  @Get()
  @ApiOkResponse({ type: OwnerPayoutNumberListDto, description: 'The numbers waiting for a decision, oldest first, at most 100' })
  list(): Promise<OwnerPayoutNumberListDto> {
    return this.numbers.list();
  }

  @Post(':id/decision')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: DecidedPayoutNumberDto, description: 'ACTIVE, SCHEDULED (a change, 72 h) or REFUSED; journaled with the reason' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: the reason not 10 to 500 characters' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'PAYOUT_NUMBER_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'PAYOUT_NUMBER_ALREADY_DECIDED; PAYOUT_NUMBER_STALE: the shop has not answered, or cancelled it; OWN_SHOP: the admin owns the shop; SHOP_NOT_APPROVED: no confirmation for a shop suspended since' })
  decide(@Param('id') id: string, @Body() body: DecidePayoutNumberDto, @CurrentUser() admin: SessionUser): Promise<DecidedPayoutNumberDto> {
    return this.numbers.decide(admin.id, id, body);
  }
}
