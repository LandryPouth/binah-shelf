import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * The short-lived cookies of a Google or Facebook sign-in (story 02-05): what the API
 * must find again when the browser comes back, sealed with an HMAC so the browser can
 * read nothing useful into them and change nothing (`state`, the PKCE verifier, `next`).
 */

/** A dedicated key, derived from the access-token secret: one secret to configure. */
export function sealCookieKey(secret: string): Buffer {
  return createHmac('sha256', secret).update('binah-shelf/social-cookie/v1').digest();
}

const MAX_SEALED_LENGTH = 4096;

const mac = (key: Buffer, body: string) => createHmac('sha256', key).update(body).digest('base64url');

/** `base64url(json).hmac`, the payload carrying its own expiry. */
export function seal(key: Buffer, payload: object, ttlMs: number, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: now + ttlMs })).toString('base64url');
  return `${body}.${mac(key, body)}`;
}

/** The payload of a value `seal` made with `key`, still live; null for anything else. */
export function openSealed<T extends object>(key: Buffer, value: string | undefined, now = Date.now()): T | null {
  if (!value || value.length > MAX_SEALED_LENGTH) return null;
  const parts = value.split('.');
  if (parts.length !== 2) return null;
  const [body, given] = parts as [string, string];
  const expected = Buffer.from(mac(key, body));
  const actual = Buffer.from(given);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof payload !== 'object' || payload === null) return null;
  const { exp, ...rest } = payload as { exp?: unknown };
  if (typeof exp !== 'number' || exp <= now) return null;
  return rest as T;
}

/**
 * Where to go once signed in: a path of this site only, as the web's `safeNext`. An
 * absolute URL, `//host`, a backslash, a control character or the sign-in pages: `/`.
 */
export function safeNextPath(next: unknown): string {
  if (typeof next !== 'string' || next.length > 2048) return '/';
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return '/';
  for (let i = 0; i < next.length; i += 1) {
    const code = next.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return '/';
  }
  const path = next.split(/[?#]/)[0]!;
  if (path === '/login' || path === '/signup') return '/';
  return next;
}
