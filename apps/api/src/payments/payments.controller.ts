import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { PerUserLimit } from '../common/throttler/user-throttler.guard.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from '../identity/public/index.js';
import { PaymentDto, PaymentQueryDto, PayOrderDto } from './payments.dto.js';
import { PaymentsService } from './payments.service.js';

/**
 * A reader's payment of their own order (story 08-01). No route says an order is paid (rule A4):
 * « Payer » asks the operator, the page reads where it stands, the polling job alone confirms.
 */
@ApiTags('payments')
@Controller('orders/:ref/payments')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
@ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: an unknown operator or field, a number that is not a Cameroon mobile number' })
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  // Per account (story 14-03): each call may ring a phone.
  @PerUserLimit('perUserPayment')
  @ApiAcceptedResponse({ type: PaymentDto, description: 'The payer is asked: a request on their phone (MTN), a code to dial (Orange, `dial`); while a payment is open, unknown or done, the same payment and nothing sent' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: "ORDER_NOT_FOUND: unknown, or another reader's" })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'ORDER_NOT_PAYABLE: no longer awaiting payment, or its reservation ended; PAYMENT_TOO_LATE: less than 2 minutes of reservation left (4 for Orange); ORDER_SHOP_UNAVAILABLE: the shop was suspended since the order; PAYMENT_DUPLICATE_WAIT: the same number and amount were just asked (this order’s 600, or another order of the account under way for less than 10 minutes); PAYMENT_DUPLICATE_CONFIRM: send it again with `confirmDuplicate` (and `confirmOther` as shown). Both carry `details` `{ here, secondsLeft, other }`, `here`: this order has its own refusal; …_WAIT also carries `payableAfterWait`: the reservation still leaves time to pay once the wait is over, and `orangeSecondsLeft`: how long an Orange number can still be asked. Nothing sent' })
  @ApiUnprocessableEntityResponse({ type: ApiErrorDto, description: 'PAYMENT_CONSENT_REQUIRED: an Orange payment without `consent: true`. Nothing written nor sent' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED (`Retry-After`): more than 10 payments an hour from one account; without `Retry-After`, `details.limit` = `payingNumber`: more than 5 requests an hour to one number whatever the account, or 3 from this one' })
  pay(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Query() _query: PaymentQueryDto, @Body() body: PayOrderDto): Promise<PaymentDto> {
    return this.payments.pay(user.id, ref.toUpperCase(), body);
  }

  @Get('current')
  @ApiOkResponse({ type: PaymentDto, description: 'Where the payment stands, as the page reads it every 3 s' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: "ORDER_NOT_FOUND: unknown, or another reader's; PAYMENT_NOT_FOUND: nothing asked yet" })
  current(@CurrentUser() user: SessionUser, @Param('ref') ref: string, @Query() _query: PaymentQueryDto): Promise<PaymentDto> {
    return this.payments.current(user.id, ref.toUpperCase());
  }
}
