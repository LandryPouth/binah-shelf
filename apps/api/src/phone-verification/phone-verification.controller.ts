import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiGoneResponse,
  ApiNoContentResponse,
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
  PhoneCallbackDto,
  PhoneCodeSentDto,
  PhoneVerifiedDto,
  RequestPhoneCodeDto,
} from './phone-verification.dto.js';
import { PhoneVerificationService } from './phone-verification.service.js';

/**
 * Per client address, on top of the per-account limits: 10 codes asked and 30 codes typed a
 * minute caps account farming from one address. PHONE_CODE_IP_LIMIT lifts it for the e2e suite.
 */
const ipLimit = (fallback: number) => ({
  default: { ttl: 60_000, limit: () => Number(process.env.PHONE_CODE_IP_LIMIT) || fallback },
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

  @Post()
  @Throttle(ipLimit(10))
  @ApiCreatedResponse({ type: PhoneCodeSentDto, description: 'Sent on WhatsApp; earlier codes of the account die' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED; INVALID_PHONE (Cameroon only)' })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'PHONE_NOT_ON_WHATSAPP; PHONE_REFUSED (WhatsApp refuses the number)',
  })
  @ApiTooManyRequestsResponse({
    type: ApiErrorDto,
    description: 'TOO_MANY_CODES (3 an hour) or RESEND_TOO_SOON (60 s), with details.retryAfter in seconds; RATE_LIMITED',
  })
  @ApiServiceUnavailableResponse({ type: ApiErrorDto, description: 'PHONE_PROVIDER_UNAVAILABLE: not counted' })
  request(@CurrentUser() user: SessionUser, @Body() dto: RequestPhoneCodeDto): Promise<PhoneCodeSentDto> {
    return this.verifications.issue(user, dto.phone);
  }

  @Post('check')
  @HttpCode(HttpStatus.OK)
  @Throttle(ipLimit(30))
  @ApiOkResponse({ type: PhoneVerifiedDto, description: 'The right code: the number is verified' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: not six digits (no try counted)' })
  @ApiUnprocessableEntityResponse({ type: ApiErrorDto, description: 'CODE_INVALID, with details.attemptsLeft' })
  @ApiGoneResponse({ type: ApiErrorDto, description: 'CODE_DEAD: expired, spent, 3 wrong tries or replaced' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED' })
  check(@CurrentUser() user: SessionUser, @Body() dto: CheckPhoneCodeDto): Promise<PhoneVerifiedDto> {
    return this.verifications.check(user, dto.code);
  }

  @Post('callback')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle(ipLimit(10))
  @ApiNoContentResponse({ description: 'Recorded for the team (once a day per account): « L’équipe vous rappelle sous 24 h. »' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED; INVALID_PHONE' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED' })
  async callback(@CurrentUser() user: SessionUser, @Body() dto: PhoneCallbackDto): Promise<void> {
    await this.verifications.requestCallback(user, dto.phone);
  }
}
