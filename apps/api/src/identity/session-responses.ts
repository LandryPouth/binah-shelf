import type { CookieSerializeOptions } from '@nestjs/common';
import { Inject, Injectable } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  SESSION_HINT_COOKIE,
  sessionCookies,
} from './auth-cookies.js';
import type { SessionUserDto } from './auth.dto.js';
import type { SignedIn } from './auth.service.js';
import type { IdentityConfig } from './identity.config.js';
import { IDENTITY_CONFIG } from './identity.tokens.js';

/** Writes and clears the session cookies on a response: every sign-in path goes through here. */
@Injectable()
export class SessionResponses {
  private readonly cookies: ReturnType<typeof sessionCookies>;

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    @Inject(IDENTITY_CONFIG) private readonly config: IdentityConfig,
  ) {
    this.cookies = sessionCookies(config.secureCookies);
  }

  /** Sets the access, refresh and hint cookies; answers the user, never a token. */
  signedIn(res: unknown, { user, tokens }: SignedIn): SessionUserDto {
    const adapter = this.adapterHost.httpAdapter;
    adapter.setCookie(res, ACCESS_COOKIE, tokens.accessToken, this.cookies.access);
    adapter.setCookie(res, REFRESH_COOKIE, tokens.refreshToken, this.cookies.refresh);
    adapter.setCookie(res, SESSION_HINT_COOKIE, '1', this.cookies.hint);
    return user as SessionUserDto;
  }

  /** Clears each cookie on the path it was set on, or the browser keeps it. */
  clear(res: unknown): void {
    const adapter = this.adapterHost.httpAdapter;
    const { maxAge: _a, ...access } = this.cookies.access;
    const { maxAge: _r, ...refresh } = this.cookies.refresh;
    const { maxAge: _h, ...hint } = this.cookies.hint;
    adapter.clearCookie(res, ACCESS_COOKIE, access);
    adapter.clearCookie(res, REFRESH_COOKIE, refresh);
    adapter.clearCookie(res, SESSION_HINT_COOKIE, hint);
  }

  /** `Cache-Control: no-store`: an answer that sets a flow or session cookie is never cached. */
  noStore(res: unknown): void {
    this.adapterHost.httpAdapter.setHeader(res, 'Cache-Control', 'no-store');
  }

  /** Another httpOnly, SameSite=Lax cookie of the sign-in flows, `Secure` like the session's. */
  setCookie(res: unknown, name: string, value: string, options: Omit<CookieSerializeOptions, 'httpOnly' | 'secure' | 'sameSite'>): void {
    this.adapterHost.httpAdapter.setCookie(res, name, value, this.flowCookie(options));
  }

  clearCookie(res: unknown, name: string, options: Omit<CookieSerializeOptions, 'httpOnly' | 'secure' | 'sameSite' | 'maxAge'>): void {
    this.adapterHost.httpAdapter.clearCookie(res, name, this.flowCookie(options));
  }

  private flowCookie(options: CookieSerializeOptions): CookieSerializeOptions {
    return { ...options, httpOnly: true, secure: this.config.secureCookies, sameSite: 'lax' };
  }
}
