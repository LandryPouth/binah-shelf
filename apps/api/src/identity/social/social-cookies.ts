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
  return openSealedUntil<T>(key, value, now)?.payload ?? null;
}

/** Same, with the expiry it was sealed with: a renewed cookie keeps it, never a fresh one. */
export function openSealedUntil<T extends object>(
  key: Buffer,
  value: string | undefined,
  now = Date.now(),
): { payload: T; exp: number } | null {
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
  return { payload: rest as T, exp };
}

/**
 * Where to go once signed in: a path of this site only. The rule is `safeNext` of
 * `@binah/shared`; the API's build cannot load that package at run time, so this is its
 * copy, held equal by `social-cookies.spec.ts` over the shared `SAFE_NEXT_CASES`.
 */
export function safeNextPath(next: unknown): string {
  const value = Array.isArray(next) ? (next as unknown[])[0] : next;
  if (typeof value !== 'string' || value.length > 2048) return '/';
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return '/';
  }
  // The sign-in addresses, in either language too (`/en/login`, story 12-01).
  const path = value.split(/[?#]/)[0]!.replace(/^\/(fr|en)(?=\/|$)/, '') || '/';
  if (path === '/login' || path === '/signup') return '/';
  return value;
}
