import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Time-based one-time codes (RFC 6238 over RFC 4226), as authenticator apps compute them:
 * HMAC-SHA-1, 6 digits, 30-second steps from the Unix epoch. `node:crypto` only (story 10-07).
 */
export const TOTP_STEP_SECONDS = 30;
export const TOTP_DIGITS = 6;
/** Steps accepted either side of the server's: ±30 s of clock drift on the admin's phone. */
export const TOTP_WINDOW = 1;
const SECRET_BYTES = 20;
const ISSUER = 'Binah Shelf';
const SIX_DIGITS = /^\d{6}$/;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** A fresh 160-bit secret (RFC 4226's recommended length). */
export function newTotpSecret(): Buffer {
  return randomBytes(SECRET_BYTES);
}

/** The step holding the instant `ms` (milliseconds since the epoch). */
export function stepAt(ms: number): number {
  return Math.floor(ms / 1000 / TOTP_STEP_SECONDS);
}

/** The 6-digit code of `step` (RFC 4226 dynamic truncation). */
export function totpAt(secret: Buffer, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', secret).update(counter).digest();
  const offset = mac[mac.length - 1]! & 0x0f;
  const binary = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** TOTP_DIGITS;
  return binary.toString().padStart(TOTP_DIGITS, '0');
}

/**
 * The step `code` belongs to, within ±`TOTP_WINDOW` of `now`'s, and later than `lastUsedStep`
 * (a code, or an earlier one, is never accepted twice); `null` otherwise. Every candidate is
 * compared in constant time, and all of them are computed whatever matches.
 */
export function matchingStep(secret: Buffer, code: string, now: number, lastUsedStep: number | null): number | null {
  if (!SIX_DIGITS.test(code)) return null;
  const typed = Buffer.from(code);
  const current = stepAt(now);
  let found: number | null = null;
  for (let step = current - TOTP_WINDOW; step <= current + TOTP_WINDOW; step++) {
    const same = timingSafeEqual(typed, Buffer.from(totpAt(secret, step)));
    if (same && found === null && (lastUsedStep === null || step > lastUsedStep)) found = step;
  }
  return found;
}

/** RFC 4648 base32 without padding: the secret as the apps take it. */
export function base32Encode(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

/** Reads base32 typed by a person: case and spaces ignored, padding allowed; anything else throws. */
export function base32Decode(text: string): Buffer {
  const clean = text.replace(/[\s=]/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index < 0) throw new Error('Not base32');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** `otpauth://totp/Binah%20Shelf:<email>?secret=…&issuer=Binah%20Shelf&…`: what the QR code holds. */
export function otpauthUri(email: string, secretBase32: string): string {
  const label = `${encodeURIComponent(ISSUER)}:${encodeURIComponent(email)}`;
  const params = [
    `secret=${secretBase32}`,
    `issuer=${encodeURIComponent(ISSUER)}`,
    'algorithm=SHA1',
    `digits=${TOTP_DIGITS}`,
    `period=${TOTP_STEP_SECONDS}`,
  ].join('&');
  return `otpauth://totp/${label}?${params}`;
}
