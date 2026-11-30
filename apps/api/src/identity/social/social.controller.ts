import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Post, Query, Redirect, Req, Res } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiFoundResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { clientIp } from '../../common/client-ip.js';
import { ApiError, ApiErrorDto } from '../../common/errors/api-error.js';
import { readCookie } from '../auth-cookies.js';
import { SessionResponses } from '../session-responses.js';
import { SOCIAL_PROVIDERS } from './social.config.js';
import { SocialEmailConfirmDto, SocialEmailDto, SocialPendingDto, SocialProvidersDto, SocialSignedInDto } from './social.dto.js';
import { type CallbackOutcome, PENDING_TTL_MS, SocialSignIn, STATE_TTL_MS } from './social-sign-in.service.js';

/** The flow cookies travel only to these routes, through the web's same-origin rewrite. */
export const SOCIAL_COOKIE_PATH = '/api/v1/auth/social';
export const STATE_COOKIE = 'social_state';
export const PENDING_COOKIE = 'social_pending';

const providerParam = { name: 'provider', enum: SOCIAL_PROVIDERS, enumName: 'SocialProvider' } as const;

/** Sign in with Google or Facebook (story 02-05). Redirects land on web pages, never on an API error page. */
@ApiTags('auth')
@Controller('auth')
export class SocialController {
  constructor(
    private readonly social: SocialSignIn,
    private readonly responses: SessionResponses,
  ) {}

  @Get('providers')
  @ApiOkResponse({ type: SocialProvidersDto, description: 'The configured sign-in services; none without keys' })
  providers(): SocialProvidersDto {
    return { providers: this.social.configured() };
  }

  // Declared before `social/:provider`, which would otherwise take « pending » for a provider.
  /** The sign-in waiting in this browser, for `/complete-email`: its provider, and the address it offered (unverified). */
  @Get('social/pending')
  @ApiOkResponse({ type: SocialPendingDto })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'SOCIAL_LINK_INVALID: no sign-in waiting in this browser' })
  pending(@Headers('cookie') cookie: string | undefined): SocialPendingDto {
    const pending = this.social.pending(readCookie(cookie, PENDING_COOKIE));
    if (!pending)
      throw new ApiError(HttpStatus.BAD_REQUEST, 'SOCIAL_LINK_INVALID', 'Aucune connexion en attente. Recommencez la connexion.');
    return pending;
  }

  /** Leaves for the provider, `state` and the PKCE verifier kept in a sealed httpOnly cookie (10 min). */
  @Get('social/:provider')
  @Redirect()
  @ApiParam(providerParam)
  @ApiQuery({ name: 'next', required: false, description: 'Where to go once signed in: a path of this site' })
  @ApiFoundResponse({ description: 'To the provider’s consent page' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'NOT_FOUND: an unknown or unconfigured provider' })
  start(
    @Param('provider') provider: string,
    @Query('next') next: unknown,
    @Headers('x-forwarded-host') forwardedHost: string | undefined,
    @Res({ passthrough: true }) res: unknown,
  ): { url: string; statusCode: number } {
    const { url, stateCookie } = this.social.start(provider, next, forwardedHost);
    this.responses.setCookie(res, STATE_COOKIE, stateCookie, { path: SOCIAL_COOKIE_PATH, maxAge: STATE_TTL_MS / 1000 });
    return { url, statusCode: HttpStatus.FOUND };
  }

  /**
   * The provider's redirect. Signed in: the session cookies and `next`. No trusted
   * address: `/complete-email`. Anything else: `/login?social=<reason>&provider=…`.
   */
  @Get('social/:provider/callback')
  @Redirect()
  @ApiParam(providerParam)
  @ApiFoundResponse({ description: 'To `next`, `/complete-email` or `/login?social=cancelled|failed|email_exists|already_linked`' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'NOT_FOUND: an unknown or unconfigured provider' })
  async callback(
    @Param('provider') provider: string,
    @Query() query: Record<string, unknown>,
    @Headers('cookie') cookie: string | undefined,
    @Headers('user-agent') userAgent: string | undefined,
    @Res({ passthrough: true }) res: unknown,
  ): Promise<{ url: string; statusCode: number }> {
    const outcome = await this.social.callback(provider, query, readCookie(cookie, STATE_COOKIE), userAgent);
    // Single use, whatever happened.
    this.responses.clearCookie(res, STATE_COOKIE, { path: SOCIAL_COOKIE_PATH });
    return { url: this.landing(res, outcome), statusCode: HttpStatus.FOUND };
  }

  /** Sends the link proving the typed address; only from the browser that came back from the provider. */
  @Post('social/email')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiAcceptedResponse({ description: 'A link is on its way; this browser’s pending cookie is renewed' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'SOCIAL_LINK_INVALID (no sign-in waiting in this browser), or VALIDATION_FAILED' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: 3 requests in 15 minutes per email and per address' })
  requestEmail(
    @Body() dto: SocialEmailDto,
    @Headers('cookie') cookie: string | undefined,
    @Req() req: Parameters<typeof clientIp>[0],
    @Res({ passthrough: true }) res: unknown,
  ): void {
    const pending = this.social.requestEmail(readCookie(cookie, PENDING_COOKIE), dto.email, clientIp(req));
    this.responses.setCookie(res, PENDING_COOKIE, pending, { path: SOCIAL_COOKIE_PATH, maxAge: PENDING_TTL_MS / 1000 });
  }

  /** The link of that email, followed in the same browser: links or creates the account and signs in. */
  @Post('social/email/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: SocialSignedInDto, description: 'Signed in: sets the session cookies' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'SOCIAL_LINK_INVALID (another browser, a stale or wrong link), or VALIDATION_FAILED' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'SOCIAL_ALREADY_LINKED: that account has another account of this provider' })
  async confirmEmail(
    @Body() dto: SocialEmailConfirmDto,
    @Headers('cookie') cookie: string | undefined,
    @Headers('user-agent') userAgent: string | undefined,
    @Res({ passthrough: true }) res: unknown,
  ): Promise<SocialSignedInDto> {
    const { signedIn, next } = await this.social.confirmEmail(readCookie(cookie, PENDING_COOKIE), dto.token, userAgent);
    this.responses.clearCookie(res, PENDING_COOKIE, { path: SOCIAL_COOKIE_PATH });
    this.responses.signedIn(res, signedIn);
    return { next };
  }

  private landing(res: unknown, outcome: CallbackOutcome): string {
    switch (outcome.kind) {
      case 'signedIn':
        this.responses.signedIn(res, outcome.signedIn);
        return outcome.next;
      case 'needsEmail':
        this.responses.setCookie(res, PENDING_COOKIE, outcome.pending, { path: SOCIAL_COOKIE_PATH, maxAge: PENDING_TTL_MS / 1000 });
        return `/complete-email?provider=${outcome.provider}`;
      case 'failed': {
        const params = new URLSearchParams();
        if (outcome.next !== '/') params.set('next', outcome.next);
        params.set('social', outcome.reason);
        params.set('provider', outcome.provider);
        return `/login?${params.toString()}`;
      }
    }
  }
}
