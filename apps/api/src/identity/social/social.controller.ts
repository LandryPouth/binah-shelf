import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Logger, Param, Post, Query, Redirect, Req, Res } from '@nestjs/common';
import { localeOfAcceptLanguage } from '../locale.js';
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
import { ApiErrorDto } from '../../common/errors/api-error.js';
import { readCookie, REFRESH_COOKIE } from '../auth-cookies.js';
import { AuthService, type SignedIn } from '../auth.service.js';
import { SessionResponses } from '../session-responses.js';
import { SOCIAL_PROVIDERS } from './social.config.js';
import { SocialEmailConfirmDto, SocialEmailDto, SocialPendingDto, SocialProvidersDto, SocialSignedInDto } from './social.dto.js';
import {
  type CallbackOutcome,
  PENDING_TTL_MS,
  SocialSignIn,
  STATE_COOKIE_PREFIX,
  STATE_TTL_MS,
} from './social-sign-in.service.js';

/** The flow cookies travel only to these routes, through the web's same-origin rewrite. */
export const SOCIAL_COOKIE_PATH = '/api/v1/auth/social';
export const PENDING_COOKIE = 'social_pending';

const providerParam = { name: 'provider', enum: SOCIAL_PROVIDERS, enumName: 'SocialProvider' } as const;

/** Every `social_state_*` cookie of a `Cookie` header, by name. */
function stateCookies(header: string | undefined): Record<string, string> {
  const found: Record<string, string> = {};
  for (const part of header?.split(';') ?? []) {
    const name = part.slice(0, part.indexOf('=')).trim();
    if (name.startsWith(STATE_COOKIE_PREFIX)) {
      const value = readCookie(header, name);
      if (value) found[name] = value;
    }
  }
  return found;
}

/**
 * Sign in with Google or Facebook (story 02-05). Redirects land on web pages, never on an
 * API error page. Every answer that sets a flow or session cookie is `no-store`: a cache
 * in front must never hand one browser's `state` to another.
 */
@ApiTags('auth')
@Controller('auth')
export class SocialController {
  private readonly logger = new Logger(SocialController.name);

  constructor(
    private readonly social: SocialSignIn,
    private readonly auth: AuthService,
    private readonly responses: SessionResponses,
  ) {}

  @Get('providers')
  @ApiOkResponse({ type: SocialProvidersDto, description: 'The configured sign-in services; none without keys' })
  providers(): SocialProvidersDto {
    return { providers: this.social.configured() };
  }

  // Declared before `social/:provider`, which would otherwise take « pending » for a provider.
  /** The sign-in waiting in this browser, for `/complete-email`; both fields null when none waits. */
  @Get('social/pending')
  @ApiOkResponse({ type: SocialPendingDto })
  pending(@Headers('cookie') cookie: string | undefined, @Res({ passthrough: true }) res: unknown): SocialPendingDto {
    this.responses.noStore(res);
    return this.social.pending(readCookie(cookie, PENDING_COOKIE));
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
    @Headers('cookie') cookie: string | undefined,
    @Res({ passthrough: true }) res: unknown,
  ): { url: string; statusCode: number } {
    const { url, stateCookie, cookieName } = this.social.start(provider, next, forwardedHost);
    this.responses.noStore(res);
    // Repeated taps must not pile cookies up past the header limit: the newest few stay.
    for (const stale of this.social.staleStateCookies(stateCookies(cookie)))
      this.responses.clearCookie(res, stale, { path: SOCIAL_COOKIE_PATH });
    this.responses.setCookie(res, cookieName, stateCookie, { path: SOCIAL_COOKIE_PATH, maxAge: STATE_TTL_MS / 1000 });
    return { url, statusCode: HttpStatus.FOUND };
  }

  /**
   * The provider's redirect. Signed in: the session cookies and `next`. No trusted
   * address: `/complete-email`. Anything else: `/login?social=<reason>&social_provider=…`.
   */
  @Get('social/:provider/callback')
  @Redirect()
  @ApiParam(providerParam)
  @ApiFoundResponse({ description: 'To `next`, `/complete-email` or `/login?social=cancelled|failed|email_exists|already_linked&social_provider=…`' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'NOT_FOUND: an unknown or unconfigured provider' })
  async callback(
    @Param('provider') provider: string,
    @Query() query: Record<string, unknown>,
    @Headers('cookie') cookie: string | undefined,
    @Headers('user-agent') userAgent: string | undefined,
    @Headers('accept-language') acceptLanguage: string | undefined,
    @Res({ passthrough: true }) res: unknown,
  ): Promise<{ url: string; statusCode: number }> {
    const cookies = stateCookies(cookie);
    const name = this.social.stateCookieFor(provider, query, cookies);
    const outcome = await this.social.callback(provider, query, name ? cookies[name] : undefined, userAgent, localeOfAcceptLanguage(acceptLanguage));
    this.responses.noStore(res);
    // Single use, whatever happened.
    if (name) this.responses.clearCookie(res, name, { path: SOCIAL_COOKIE_PATH });
    return { url: await this.landing(res, cookie, outcome), statusCode: HttpStatus.FOUND };
  }

  /** Sends the link proving the typed address; only from the browser that came back from the provider. */
  @Post('social/email')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiAcceptedResponse({ description: 'A link is on its way; this browser’s pending cookie holds its hash (same expiry)' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'SOCIAL_LINK_INVALID (no sign-in waiting in this browser), or VALIDATION_FAILED' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: 3 requests in 15 minutes per email and per address' })
  requestEmail(
    @Body() dto: SocialEmailDto,
    @Headers('cookie') cookie: string | undefined,
    @Req() req: Parameters<typeof clientIp>[0],
    @Res({ passthrough: true }) res: unknown,
    @Headers('accept-language') acceptLanguage: string | undefined,
  ): void {
    // The typed address may have no account yet: its email speaks the page's language (story 12-02),
    // sent in the body by the web (review round 1, P2-1), else the client's Accept-Language.
    const pending = this.social.requestEmail(readCookie(cookie, PENDING_COOKIE), dto.email, clientIp(req), dto.locale ?? localeOfAcceptLanguage(acceptLanguage));
    this.responses.noStore(res);
    this.responses.setCookie(res, PENDING_COOKIE, pending.value, { path: SOCIAL_COOKIE_PATH, maxAge: pending.maxAgeSeconds });
  }

  /** The link of that email, followed in the same browser: links or creates the account and signs in. */
  @Post('social/email/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: SocialSignedInDto, description: 'Signed in: sets the session cookies' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'SOCIAL_LINK_INVALID (another browser, a stale or wrong link), or VALIDATION_FAILED' })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description: 'SOCIAL_ALREADY_LINKED (details.provider): that account has another account of this provider',
  })
  async confirmEmail(
    @Body() dto: SocialEmailConfirmDto,
    @Headers('cookie') cookie: string | undefined,
    @Headers('user-agent') userAgent: string | undefined,
    @Headers('accept-language') acceptLanguage: string | undefined,
    @Res({ passthrough: true }) res: unknown,
  ): Promise<SocialSignedInDto> {
    this.responses.noStore(res);
    const { signedIn, next } = await this.social.confirmEmail(
      readCookie(cookie, PENDING_COOKIE),
      dto.token,
      userAgent,
      localeOfAcceptLanguage(acceptLanguage),
    );
    this.responses.clearCookie(res, PENDING_COOKIE, { path: SOCIAL_COOKIE_PATH });
    await this.replaceSession(res, cookie, signedIn);
    return { next };
  }

  private async landing(res: unknown, cookie: string | undefined, outcome: CallbackOutcome): Promise<string> {
    switch (outcome.kind) {
      case 'signedIn':
        await this.replaceSession(res, cookie, outcome.signedIn);
        return outcome.next;
      case 'needsEmail':
        this.responses.setCookie(res, PENDING_COOKIE, outcome.pending, { path: SOCIAL_COOKIE_PATH, maxAge: PENDING_TTL_MS / 1000 });
        return `/complete-email?provider=${outcome.provider}`;
      case 'failed': {
        const params = new URLSearchParams();
        if (outcome.next !== '/') params.set('next', outcome.next);
        params.set('social', outcome.reason);
        params.set('social_provider', outcome.provider);
        return `/login?${params.toString()}`;
      }
    }
  }

  /**
   * The new session's cookies replace this browser's; the session they replace is revoked
   * first (signed in as A, then Google as B: A's refresh token must not live on unseen).
   * The refresh cookie reaches these routes: its path, `/api/v1/auth`, contains them.
   */
  private async replaceSession(res: unknown, cookie: string | undefined, signedIn: SignedIn): Promise<void> {
    // Best effort: the new session is already issued, its cookies must be set whatever happens here.
    try {
      await this.auth.logout(readCookie(cookie, REFRESH_COOKIE));
    } catch (error) {
      this.logger.error(error);
    }
    this.responses.signedIn(res, signedIn);
  }
}
