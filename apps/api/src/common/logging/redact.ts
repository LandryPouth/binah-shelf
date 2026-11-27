/**
 * Removes personal data from what is about to be logged (Cameroon law 2024/017:
 * names, phones, addresses and payout numbers never reach the logs).
 *
 * Two layers: a value under a sensitive key is replaced whatever it is, and every
 * other string is scrubbed of what looks like an email, a phone number or the
 * credentials of a connection string. A free
 * postal address can only be caught by its key, so code logs addresses under one.
 */
const SENSITIVE_KEYS = new Set([
  'email',
  'phone',
  'phonenumber',
  'mobile',
  'msisdn',
  'telephone',
  'tel',
  'address',
  'street',
  'name',
  'firstname',
  'lastname',
  'fullname',
  'password',
  'token',
  'accesstoken',
  'refreshtoken',
  'secret',
  'authorization',
  'cookie',
  'setcookie',
  'deliverycode',
  'payoutnumber',
]);

/** Keys whose values are ours and safe, and must stay intact (a uuid looks like digits). */
const TRUSTED_KEYS = new Set([
  'level',
  'time',
  'context',
  'requestId',
  'method',
  'status',
  'durationMs',
]);

/** `scheme://user:password@` in a connection string or URL. */
const URL_CREDENTIALS = /([a-z][a-z0-9+.-]*:\/\/)[^\s:@/]+:[^\s@/]+@/gi;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/** Nine digits or more, optionally after + or 00, with spaces, dots or dashes between them. */
const PHONE = /(?<![\w-])(?:\+|00)?\d(?:[\s.-]?\d){8,}(?![\w-])/g;

export const REDACTED = '[redacted]';

function normalize(key: string): string {
  return key
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/\d+$/, '');
}

export function isSensitiveKey(key: string): boolean {
  const k = normalize(key);
  return (
    SENSITIVE_KEYS.has(k) ||
    k.endsWith('email') ||
    k.endsWith('phone') ||
    k.endsWith('address')
  );
}

export function scrubText(text: string): string {
  return text
    .replace(URL_CREDENTIALS, '$1[credentials]@')
    .replace(EMAIL, '[email]')
    .replace(PHONE, '[phone]');
}

export function redact(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return scrubText(value);
  if (value === null || typeof value !== 'object') return value;
  if (depth > 6) return '[truncated]';
  if (value instanceof Error)
    return { name: value.name, message: scrubText(value.message) };
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    if (isSensitiveKey(key)) out[key] = REDACTED;
    else if (depth === 0 && TRUSTED_KEYS.has(key)) out[key] = v;
    else out[key] = redact(v, depth + 1);
  }
  return out;
}
