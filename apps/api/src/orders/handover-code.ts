import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * The 4-digit code the reader gives at handover (story 09-01, rule « the seller never sees it
 * before »): `HMAC-SHA256(secret, orderId:generation)`, its first 32 bits modulo 10 000, leading
 * zeros kept. Never stored, never logged: it is computed again whenever it is shown or checked.
 * `generation` is `Order.handoverCodeGeneration` (1), so a later story can issue a new code.
 * The modulo's bias (2^32 mod 10^4 = 7 296 values one in 429 497 more likely) is negligible.
 */
export function handoverCode(secret: string, orderId: string, generation: number): string {
  const mac = createHmac('sha256', secret).update(`${orderId}:${generation}`).digest();
  return String(mac.readUInt32BE(0) % 10_000).padStart(4, '0');
}

/** Whether `given` is this order's code: exactly four ASCII digits, compared in constant time. */
export function handoverCodeMatches(secret: string, orderId: string, generation: number, given: string): boolean {
  if (!/^[0-9]{4}$/.test(given)) return false;
  return timingSafeEqual(Buffer.from(handoverCode(secret, orderId, generation)), Buffer.from(given));
}
