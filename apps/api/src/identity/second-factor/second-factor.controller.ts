import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiOkResponse, ApiTags, ApiTooManyRequestsResponse, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../../common/errors/api-error.js';
import { PerUserLimit } from '../../common/throttler/user-throttler.guard.js';
import { CurrentUser, Roles, type SessionUser } from '../public/index.js';
import { SecondFactorExempt } from '../public/roles.js';
import { sessionFactsOf } from '../session-facts.js';
import {
  SecondFactorCodeDto,
  SecondFactorEnrolledDto,
  SecondFactorSetupDto,
  SecondFactorStatusDto,
  SecondFactorVerifiedDto,
  SecondFactorVerifyDto,
} from './second-factor.dto.js';
import { SecondFactorService } from './second-factor.service.js';

/**
 * The admin's second factor (story 10-07): a confirmed ADMIN only (404 to anyone else, signed
 * out included), and the only admin-only routes reachable before the session holds it.
 */
@ApiTags('me')
@Controller('me/second-factor')
@Roles('ADMIN')
@SecondFactorExempt()
export class SecondFactorController {
  constructor(private readonly secondFactor: SecondFactorService) {}

  @Get()
  @ApiOkResponse({ type: SecondFactorStatusDto })
  status(@CurrentUser() user: SessionUser): Promise<SecondFactorStatusDto> {
    return this.secondFactor.status(user, sessionFactsOf(user));
  }

  @Post('setup')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: SecondFactorSetupDto, description: 'A new secret, pending until its first code; replaces an unconfirmed one' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'SECOND_FACTOR_ENROLLED' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: 5 setups in 15 minutes per account' })
  @PerUserLimit('perUserSecondFactorSetup')
  setup(@CurrentUser() user: SessionUser): Promise<SecondFactorSetupDto> {
    return this.secondFactor.setup(user);
  }

  @Post('confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: SecondFactorEnrolledDto, description: 'Enrolled; this session holds the second factor; the recovery codes, shown once' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'SECOND_FACTOR_INVALID or VALIDATION_FAILED' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'SECOND_FACTOR_NOT_ENROLLED (no setup) or SECOND_FACTOR_ENROLLED' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: 5 wrong codes in 15 minutes per account, then locked 15 minutes, or 24 hours for the third lock within a day (retryAfterSeconds gives the real wait)' })
  @ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED: an access token naming no session; renew it first' })
  confirm(@CurrentUser() user: SessionUser, @Body() dto: SecondFactorCodeDto): Promise<SecondFactorEnrolledDto> {
    return this.secondFactor.confirm(user, sessionFactsOf(user), dto.code);
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: SecondFactorVerifiedDto, description: 'This session holds the second factor for 12 hours' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'SECOND_FACTOR_INVALID, or VALIDATION_FAILED (neither or both of code and recoveryCode)' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'SECOND_FACTOR_NOT_ENROLLED' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: 5 wrong codes in 15 minutes per account, then locked 15 minutes, or 24 hours for the third lock within a day (retryAfterSeconds gives the real wait)' })
  @ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED: an access token naming no session; renew it first' })
  verify(@CurrentUser() user: SessionUser, @Body() dto: SecondFactorVerifyDto): Promise<SecondFactorVerifiedDto> {
    if ((dto.code === undefined) === (dto.recoveryCode === undefined))
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Envoyez un code ou un code de secours.');
    const proof = dto.code !== undefined ? { code: dto.code } : { recoveryCode: dto.recoveryCode! };
    return this.secondFactor.verify(user, sessionFactsOf(user), proof);
  }
}
