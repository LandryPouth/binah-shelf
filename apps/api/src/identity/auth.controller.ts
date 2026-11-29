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
import { Throttle } from '@nestjs/throttler';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { clientIp } from '../common/client-ip.js';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import {
  ACCESS_COOKIE,
  readCookie,
  REFRESH_COOKIE,
  SESSION_HINT_COOKIE,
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

  /**
   * Renews the session from the `refresh_token` cookie: new access and refresh tokens
   * (rotation). Refused (unknown, reused, revoked, unused for 30 days, or no refresh
   * cookie beside a leftover hint): 401, and the cookies are cleared so the browser stops
   * trying. Any other failure (the database unreachable) keeps them: the session lives on.
   */
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({
    type: SessionUserDto,
    description: 'Renewed: sets new session cookies',
  })
  @ApiUnauthorizedResponse({
    type: ApiErrorDto,
    description: 'UNAUTHENTICATED: no session to renew; the cookies are cleared',
  })
  async refresh(
    @Headers('cookie') cookie: string | undefined,
    @Res({ passthrough: true }) res: unknown,
  ): Promise<SessionUserDto> {
    const token = readCookie(cookie, REFRESH_COOKIE);
    try {
      return this.answer(res, await this.auth.refresh(token));
    } catch (error) {
      const refused =
        error instanceof ApiError &&
        error.getStatus() === HttpStatus.UNAUTHORIZED;
      if (refused && (token || readCookie(cookie, SESSION_HINT_COOKIE)))
        this.clear(res);
      throw error;
    }
  }

  /**
   * Signs this device out: revokes its session and clears the cookies. Keyed on the
   * refresh cookie, so an expired access token does not matter. 204, or 500 when the
   * revocation fails (database unreachable): the cookies are cleared either way, so a
   * shared computer always ends signed out locally.
   */
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Signed out, or was not signed in' })
  async logout(
    @Headers('cookie') cookie: string | undefined,
    @Res({ passthrough: true }) res: unknown,
  ): Promise<void> {
    try {
      await this.auth.logout(readCookie(cookie, REFRESH_COOKIE));
    } finally {
      this.clear(res);
    }
  }

  @Get('me')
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
    adapter.setCookie(res, SESSION_HINT_COOKIE, '1', this.cookies.hint);
    return user as SessionUserDto;
  }

  /** Clears each cookie on the path it was set on, or the browser keeps it. */
  private clear(res: unknown): void {
    const adapter = this.adapterHost.httpAdapter;
    const { maxAge: _a, ...access } = this.cookies.access;
    const { maxAge: _r, ...refresh } = this.cookies.refresh;
    const { maxAge: _h, ...hint } = this.cookies.hint;
    adapter.clearCookie(res, ACCESS_COOKIE, access);
    adapter.clearCookie(res, REFRESH_COOKIE, refresh);
    adapter.clearCookie(res, SESSION_HINT_COOKIE, hint);
  }
}
