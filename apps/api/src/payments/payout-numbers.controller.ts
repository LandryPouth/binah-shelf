import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { clientIp } from '../common/client-ip.js';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { PerUserLimit } from '../common/throttler/user-throttler.guard.js';
import { CurrentSession, CurrentUser, type JwtClaims, Roles, type SessionUser } from '../identity/public/index.js';
import { PayoutAnswerDto, PayoutCodeDto, PayoutNumberViewDto, SubmitPayoutNumberDto } from './payout-number.dto.js';
import { PayoutNumbers } from './payout-numbers.service.js';

const NO_SHOP = 'SHOP_NOT_APPROVED: the session’s user owns no shop';
const NOT_APPROVED = 'SHOP_NOT_APPROVED: the session’s user owns no approved shop; EMAIL_NOT_CONFIRMED where a code is sent';
const NOT_FOUND = "PAYOUT_NUMBER_NOT_FOUND: unknown, or another shop's";
const STALE = 'PAYOUT_NUMBER_STALE: no longer at this step';

/**
 * « Réglages » › Versements (story 08-05): the payout number of the shop the session's user owns,
 * never a shop the request names. Every number answered is masked.
 */
@ApiTags('seller')
@Roles('SELLER', 'ADMIN')
@Controller('seller/payout-number')
export class SellerPayoutNumberController {
  constructor(private readonly numbers: PayoutNumbers) {}

  @Get()
  @ApiOkResponse({ type: PayoutNumberViewDto, description: 'The number paid, the one on its way, the last one refused; also while the shop is suspended or not approved (`canEdit` false)' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NO_SHOP })
  read(@CurrentUser() user: SessionUser): Promise<PayoutNumberViewDto> {
    return this.numbers.read(user.id);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @PerUserLimit('perUserPayoutNumber')
  @ApiOkResponse({ type: PayoutNumberViewDto, description: 'A code left for this number; an unconfirmed number typed before is void' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED; INVALID_PHONE; INVALID_CREDENTIALS: the current password, wrong or missing' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: `${NOT_APPROVED}; REAUTH_REQUIRED: an account without a password signs in with Google or Facebook again first` })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'PAYOUT_NUMBER_UNCHANGED; PAYOUT_NUMBER_CHANGE_PENDING: cancel the waiting change first' })
  @ApiUnprocessableEntityResponse({ type: ApiErrorDto, description: 'PAYOUT_NUMBER_OPERATOR_UNKNOWN; PHONE_NOT_ON_WHATSAPP; PHONE_REFUSED' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'TOO_MANY_CODES, NUMBER_TOO_MANY_CODES, RESEND_TOO_SOON (`details.retryAfter`), RATE_LIMITED' })
  @ApiResponse({ status: 503, type: ApiErrorDto, description: 'PHONE_PROVIDER_UNAVAILABLE' })
  submit(
    @CurrentUser() user: SessionUser,
    @CurrentSession() claims: JwtClaims,
    @Body() body: SubmitPayoutNumberDto,
    @Req() req: Parameters<typeof clientIp>[0],
  ): Promise<PayoutNumberViewDto> {
    return this.numbers.submit(user, body.phone, { claims, current: body.current, clientIp: clientIp(req) });
  }

  @Post(':id/code')
  @HttpCode(HttpStatus.OK)
  @PerUserLimit('perUserPayoutNumber')
  @ApiOkResponse({ type: PayoutNumberViewDto, description: 'A new code to the number on its way' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_FOUND })
  @ApiConflictResponse({ type: ApiErrorDto, description: STALE })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'TOO_MANY_CODES, NUMBER_TOO_MANY_CODES, RESEND_TOO_SOON, RATE_LIMITED' })
  resend(@CurrentUser() user: SessionUser, @Param('id') id: string): Promise<PayoutNumberViewDto> {
    return this.numbers.resend(user, id);
  }

  @Post(':id/verification')
  @HttpCode(HttpStatus.OK)
  @PerUserLimit('perUserPayoutNumber')
  @ApiOkResponse({ type: PayoutNumberViewDto, description: 'The code spent; the holder’s name read, or `HOLDER_CHECK` while the operator does not answer' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_FOUND })
  @ApiConflictResponse({ type: ApiErrorDto, description: STALE })
  @ApiResponse({ status: 410, type: ApiErrorDto, description: 'CODE_DEAD: expired, spent, three tries, replaced' })
  @ApiUnprocessableEntityResponse({ type: ApiErrorDto, description: 'CODE_INVALID (`details.attemptsLeft`)' })
  verify(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: PayoutCodeDto): Promise<PayoutNumberViewDto> {
    return this.numbers.verify(user, id, body.code);
  }

  @Post(':id/answer')
  @HttpCode(HttpStatus.OK)
  @PerUserLimit('perUserPayoutNumber')
  @ApiOkResponse({ type: PayoutNumberViewDto, description: 'Confirmed (active, or in 72 h), or left to the admin' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_FOUND })
  @ApiConflictResponse({ type: ApiErrorDto, description: `${STALE}; PAYOUT_NUMBER_EXPIRED: « Oui » 7 days after the name was read, the number is void` })
  answer(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: PayoutAnswerDto): Promise<PayoutNumberViewDto> {
    return this.numbers.answer(user, id, body.confirm);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: PayoutNumberViewDto, description: 'The number on its way dropped; also while the shop is suspended or not approved' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: 'SHOP_NOT_APPROVED: the session’s user owns no shop' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NOT_FOUND })
  @ApiConflictResponse({ type: ApiErrorDto, description: `PAYOUT_NUMBER_ALREADY_ACTIVE: its 72 h ended; ${STALE}` })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: the cancel’s own limit (`details.limit` perUserPayoutCancel), or too many ids with nothing to drop (perUserPayoutCancelMiss)' })
  cancel(@CurrentUser() user: SessionUser, @Param('id') id: string): Promise<PayoutNumberViewDto> {
    return this.numbers.cancel(user, id);
  }
}
