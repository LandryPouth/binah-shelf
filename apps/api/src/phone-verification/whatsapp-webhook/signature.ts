import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/** `sha256=` and the 64 hex digits of an HMAC-SHA256: the only header shape accepted. */
const HEADER = /^sha256=([0-9a-fA-F]{64})$/;

/**
 * Meta's `X-Hub-Signature-256: sha256=<hex>`: the HMAC-SHA256 of the request body under the
 * app secret. Computed over the exact bytes received, before any parsing (a re-serialised body
 * is other bytes), and compared in constant time. A missing, repeated, `sha1=` or malformed
 * header, or an empty secret, is refused.
 */
export function verifyMetaSignature(rawBody: Buffer, header: string | string[] | undefined, secret: string): boolean {
  if (!secret || typeof header !== 'string') return false;
  const match = HEADER.exec(header);
  if (!match) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest();
  const given = Buffer.from(match[1]!, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** The header Meta would send for `rawBody`: the dev script and the tests sign with it. */
export function signMetaBody(rawBody: Buffer | string, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`;
}

/**
 * The handshake's `hub.verify_token` against ours, in constant time whatever the lengths (both
 * hashed to 32 bytes first). Only a single non-empty string matches.
 */
export function verifyTokenMatches(given: unknown, expected: string): boolean {
  if (typeof given !== 'string' || !given || !expected) return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}
