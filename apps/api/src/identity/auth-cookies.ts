import type { CookieSerializeOptions } from '@nestjs/common';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
} from './identity.config.js';

export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';
/**
 * `signed_in=1`, on the whole site and as long as the refresh token: no secret, it only
 * tells the web server a refresh is worth trying. The refresh cookie travels on
 * `/api/v1/auth` only, so a page request never carries it.
 */
export const SESSION_HINT_COOKIE = 'signed_in';
export const SESSION_COOKIES = [ACCESS_COOKIE, REFRESH_COOKIE, SESSION_HINT_COOKIE] as const;
/** The browser reaches the API through the web's same-origin rewrite: `/api/v1/*`. */
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

/** httpOnly, SameSite=Lax, Secure outside development: the page never reads a token. */
export function sessionCookies(
  secure: boolean,
): Record<'access' | 'refresh' | 'hint', CookieSerializeOptions> {
  const base = { httpOnly: true, secure, sameSite: 'lax' as const };
  return {
    access: { ...base, path: '/', maxAge: ACCESS_TOKEN_TTL_SECONDS },
    refresh: {
      ...base,
      path: REFRESH_COOKIE_PATH,
      maxAge: REFRESH_TOKEN_TTL_SECONDS,
    },
    hint: { ...base, path: '/', maxAge: REFRESH_TOKEN_TTL_SECONDS },
  };
}

/** One cookie's value from a `Cookie` header, or `undefined`. */
export function readCookie(
  header: string | undefined,
  name: string,
): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) {
      const value = part.slice(eq + 1).trim();
      try {
        return decodeURIComponent(value);
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}
