import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { DeskPayoutDto, DeskPayoutListDto, DeskReasonDto, PayoutDesk, PayoutListQueryDto } from '../payments/public/index.js';
import { cursorOf, readCursor } from './journal.presenter.js';

const NOT_FOUND = { type: ApiErrorDto, description: 'PAYOUT_NOT_FOUND' };
const BAD_REASON = { type: ApiErrorDto, description: 'VALIDATION_FAILED: the reason not 10 to 300 characters' };

/**
 * « Versements aux boutiques » on the desk (story 08-19): the payouts that wait for a decision, and
 * « Relancer », « Annuler », « Le numéro est bon », each with a reason. None takes an amount or a
 * number, and none calls the provider.
 */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/payouts')
export class AdminPayoutsController {
  constructor(private readonly desk: PayoutDesk) {}

  @Get()
  @ApiOkResponse({ type: DeskPayoutListDto })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: another state, or a cursor this route did not write' })
  async list(@Query() { state, cursor }: PayoutListQueryDto): Promise<DeskPayoutListDto> {
    const before = cursor === undefined ? undefined : readCursor(cursor);
    if (before === null) throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Certaines informations envoyées sont invalides.', [{ field: 'cursor', rules: ['cursor'] }]);
    const { next, ...page } = await this.desk.list(state ?? 'attention', before);
    return { ...page, nextCursor: next && cursorOf(next) };
  }

  @Post(':id/resume')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: DeskPayoutDto, description: 'Queued again: only what was not paid leaves' })
  @ApiBadRequestResponse(BAD_REASON)
  @ApiNotFoundResponse(NOT_FOUND)
  @ApiConflictResponse({ type: ApiErrorDto, description: 'PAYOUT_NOT_HELD; PAYOUT_NOT_PAYABLE: the shop cannot be paid to this number now; PAYOUT_ABOVE_DAILY_LIMIT or PAYOUT_NO_ROOM: what is left does not fit in the 24 h; OWN_SHOP. Nothing written' })
  resume(@Param('id', ParseUUIDPipe) id: string, @Body() body: DeskReasonDto, @CurrentUser() admin: SessionUser): Promise<DeskPayoutDto> {
    return this.desk.resume(admin.id, id, body.reason);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: DeskPayoutDto, description: 'Failed, CANCELLED: what was not paid is the shop’s again' })
  @ApiBadRequestResponse(BAD_REASON)
  @ApiNotFoundResponse(NOT_FOUND)
  @ApiConflictResponse({ type: ApiErrorDto, description: 'PAYOUT_NOT_CANCELLABLE: sent, ended or unknown; OWN_SHOP. Nothing written' })
  cancel(@Param('id', ParseUUIDPipe) id: string, @Body() body: DeskReasonDto, @CurrentUser() admin: SessionUser): Promise<DeskPayoutDto> {
    return this.desk.cancel(admin.id, id, body.reason);
  }

  @Post(':id/clear-number')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: DeskPayoutDto, description: 'The batch may pay the same number again, from its next pass' })
  @ApiBadRequestResponse(BAD_REASON)
  @ApiNotFoundResponse(NOT_FOUND)
  @ApiConflictResponse({ type: ApiErrorDto, description: 'PAYOUT_NUMBER_NOT_REFUSED: not the shop’s latest payout with a refused number, or already said good; OWN_SHOP' })
  clearNumber(@Param('id', ParseUUIDPipe) id: string, @Body() body: DeskReasonDto, @CurrentUser() admin: SessionUser): Promise<DeskPayoutDto> {
    return this.desk.clearNumber(admin.id, id, body.reason);
  }
}
