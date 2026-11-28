import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { clientIp } from '../common/client-ip.js';
import { ApiErrorDto } from '../common/errors/api-error.js';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  sessionCookies,
} from './auth-cookies.js';
import { LoginDto, RegisterDto, SessionUserDto } from './auth.dto.js';
import { AuthService, type SignedIn } from './auth.service.js';
import type { IdentityConfig } from './identity.config.js';
import { IDENTITY_CONFIG } from './identity.tokens.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from './public/index.js';

/** Sign-up and sign-in by email. The tokens travel only in httpOnly cookies, never in a body. */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  private readonly cookies: ReturnType<typeof sessionCookies>;

  constructor(
    private readonly auth: AuthService,
    private readonly adapterHost: HttpAdapterHost,
    @Inject(IDENTITY_CONFIG) config: IdentityConfig,
  ) {
    this.cookies = sessionCookies(config.secureCookies);
  }

  @Post('register')
  @ApiCreatedResponse({
    type: SessionUserDto,
    description: 'Signed in: sets the session cookies',
  })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'VALIDATION_FAILED',
  })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'EMAIL_TAKEN' })
  async register(
    @Body() dto: RegisterDto,
    @Headers('user-agent') userAgent: string | undefined,
    @Res({ passthrough: true }) res: unknown,
  ): Promise<SessionUserDto> {
    return this.answer(res, await this.auth.register(dto, userAgent));
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  // A stricter per-address cap than the routes' 120 a minute: one address cannot try
  // email after email. LOGIN_IP_LIMIT lifts it for the e2e suite (one address).
  @Throttle({
    default: {
      ttl: 60_000,
      limit: () => Number(process.env.LOGIN_IP_LIMIT) || 30,
    },
  })
  @ApiOkResponse({
    type: SessionUserDto,
    description: 'Signed in: sets the session cookies',
  })
  @ApiUnauthorizedResponse({
    type: ApiErrorDto,
    description: 'INVALID_CREDENTIALS',
  })
  @ApiTooManyRequestsResponse({
    type: ApiErrorDto,
    description:
      'RATE_LIMITED: five failures a minute per address and email, 30 attempts a minute per address',
  })
  async login(
    @Body() dto: LoginDto,
    @Headers('user-agent') userAgent: string | undefined,
    @Req() req: Parameters<typeof clientIp>[0],
    @Res({ passthrough: true }) res: unknown,
  ): Promise<SessionUserDto> {
    return this.answer(res, await this.auth.login(dto, clientIp(req), userAgent));
  }

  @Get('me')
  // Asked by the web server on every page it renders, from its own address: under the
  // per-client limit, all visitors would share one bucket. A cookie-checked read.
  @SkipThrottle()
  @UseGuards(JwtAuthGuard)
  @ApiOkResponse({ type: SessionUserDto })
  @ApiUnauthorizedResponse({
    type: ApiErrorDto,
    description: 'UNAUTHENTICATED',
  })
  me(@CurrentUser() user: SessionUser): SessionUserDto {
    return user as SessionUserDto;
  }

  private answer(res: unknown, { user, tokens }: SignedIn): SessionUserDto {
    const adapter = this.adapterHost.httpAdapter;
    adapter.setCookie(
      res,
      ACCESS_COOKIE,
      tokens.accessToken,
      this.cookies.access,
    );
    adapter.setCookie(
      res,
      REFRESH_COOKIE,
      tokens.refreshToken,
      this.cookies.refresh,
    );
    return user as SessionUserDto;
  }
}
