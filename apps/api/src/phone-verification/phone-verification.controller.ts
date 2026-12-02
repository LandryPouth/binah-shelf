import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiGoneResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from '../identity/public/index.js';
import {
  CheckPhoneCodeDto,
  CurrentPhoneCodeDto,
  CurrentPhoneCodeQueryDto,
  MyPhoneDto,
  PhoneCallbackDto,
  PhoneCallbackRequestedDto,
  PhoneCodeSentDto,
  PhoneVerifiedDto,
  RequestPhoneCodeDto,
} from './phone-verification.dto.js';
import { PhoneVerificationService } from './phone-verification.service.js';

/**
 * Per client address and per route, on top of the per-account and per-number limits: 10 codes
 * asked, 30 codes typed and 10 callbacks a minute cap account farming from one address.
 * PHONE_CODE_IP_LIMIT_ISSUE, _CHECK and _CALLBACK lift one route each (the e2e suite).
 */
const ipLimit = (variable: string, fallback: number) => ({
  default: { ttl: 60_000, limit: () => Number(process.env[variable]) || fallback },
});

/**
 * The shop's number verified by a WhatsApp code (story 03-02). Any signed-in account, on its
 * own verification only: the account is the session's, never an id from the request.
 */
@ApiTags('phone-verifications')
@Controller('phone-verifications')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
export class PhoneVerificationController {
  constructor(private readonly verifications: PhoneVerificationService) {}

  @Get()
  @ApiOkResponse({ type: MyPhoneDto, description: 'The number this account verified within 30 days, or null' })
  mine(@CurrentUser() user: SessionUser): Promise<MyPhoneDto> {
    return this.verifications.verifiedPhone(user.id);
  }

  @Get('current')
  @ApiOkResponse({
    type: CurrentPhoneCodeDto,
    description: 'The account’s sent code `id` (or its latest) and its WhatsApp delivery status (the code step polls it after a send)',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'NO_CURRENT_CODE: no such sent code for this account' })
  current(@CurrentUser() user: SessionUser, @Query() query: CurrentPhoneCodeQueryDto): Promise<CurrentPhoneCodeDto> {
    return this.verifications.current(user.id, query.id);
  }

  @Post()
  @Throttle(ipLimit('PHONE_CODE_IP_LIMIT_ISSUE', 10))
  @ApiCreatedResponse({ type: PhoneCodeSentDto, description: 'Sent on WhatsApp; earlier codes of the account die' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED; INVALID_PHONE (Cameroon only)' })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'PHONE_NOT_ON_WHATSAPP; PHONE_REFUSED (WhatsApp refuses the number)',
  })
  @ApiTooManyRequestsResponse({
    type: ApiErrorDto,
    description:
      'TOO_MANY_CODES (3 an hour per account), NUMBER_TOO_MANY_CODES (5 an hour per number) or RESEND_TOO_SOON (60 s), with details.retryAfter in seconds; RATE_LIMITED',
  })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: 'EMAIL_NOT_CONFIRMED' })
  @ApiServiceUnavailableResponse({
    type: ApiErrorDto,
    description: 'PHONE_PROVIDER_UNAVAILABLE: not counted, unless WhatsApp timed out (the code may have arrived)',
  })
  request(@CurrentUser() user: SessionUser, @Body() dto: RequestPhoneCodeDto): Promise<PhoneCodeSentDto> {
    return this.verifications.issue(user, dto.phone);
  }

  @Post('check')
  @HttpCode(HttpStatus.OK)
  @Throttle(ipLimit('PHONE_CODE_IP_LIMIT_CHECK', 30))
  @ApiOkResponse({ type: PhoneVerifiedDto, description: 'The right code: the number is verified' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: not six digits (no try counted)' })
  @ApiUnprocessableEntityResponse({ type: ApiErrorDto, description: 'CODE_INVALID, with details.attemptsLeft' })
  @ApiGoneResponse({ type: ApiErrorDto, description: 'CODE_DEAD: expired, spent, 3 wrong tries or replaced' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED' })
  check(@CurrentUser() user: SessionUser, @Body() dto: CheckPhoneCodeDto): Promise<PhoneVerifiedDto> {
    return this.verifications.check(user, dto.code);
  }

  @Post('callback')
  @HttpCode(HttpStatus.OK)
  @Throttle(ipLimit('PHONE_CODE_IP_LIMIT_CALLBACK', 10))
  @ApiOkResponse({
    type: PhoneCallbackRequestedDto,
    description: 'Recorded for the team, one number a day per account (replaced: another number earlier that day): « L’équipe vous rappelle sous 24 h. »',
  })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED; INVALID_PHONE' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: 'EMAIL_NOT_CONFIRMED' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'CALLBACK_NOT_NEEDED: no failed WhatsApp send to this number in 24 h' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED' })
  callback(@CurrentUser() user: SessionUser, @Body() dto: PhoneCallbackDto): Promise<PhoneCallbackRequestedDto> {
    return this.verifications.requestCallback(user, dto.phone);
  }
}
