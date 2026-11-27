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
  'mobile',
  'msisdn',
  'tel',
  'street',
  'setcookie',
  'deliverycode',
  'payoutnumber',
  // French keys used by forms and seeds
  'prenom',
  'quartier',
  'ville',
]);

/**
 * A key ending in one of these is sensitive (`buyerName`, `newPassword`,
 * `x-api-key`, `sessionToken`, `proxy-authorization`, `numeroPaiement`…).
 */
const SENSITIVE_SUFFIXES = [
  'email',
  'phone',
  'phonenumber',
  'telephone',
  'address',
  'adresse',
  'name',
  'nom',
  'numero',
  'password',
  'passwd',
  'secret',
  'token',
  'jwt',
  'apikey',
  'authorization',
  'cookie',
  'otp',
  'pin',
];

/** French keys put the noun first: `numeroPaiement`, `adresseLivraison`, `motDePasseNouveau`. */
const SENSITIVE_PREFIXES = ['numero', 'telephone', 'adresse', 'motdepasse'];

/**
 * Keys ending in `code` are sensitive (a delivery code, an OTP), except when the
 * value is a code constant of ours or of a library: `INTERNAL`, `NOT_FOUND`, `P2002`.
 */
const CODE_CONSTANT = /^(?:[A-Z][A-Z0-9_]*|P\d{4})$/;

/**
 * Top-level keys the logger writes itself; their primitive values are kept as they
 * are (a uuid would look like a phone number to the text scrubber).
 */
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
    SENSITIVE_SUFFIXES.some((s) => k.endsWith(s)) ||
    SENSITIVE_PREFIXES.some((p) => k.startsWith(p))
  );
}

function isSensitiveEntry(key: string, value: unknown): boolean {
  if (isSensitiveKey(key)) return true;
  if (!normalize(key).endsWith('code')) return false;
  return !(typeof value === 'string' && CODE_CONSTANT.test(value));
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
    if (isSensitiveEntry(key, v)) out[key] = REDACTED;
    else if (
      depth === 0 &&
      TRUSTED_KEYS.has(key) &&
      (v === null || typeof v !== 'object')
    )
      out[key] = v;
    else out[key] = redact(v, depth + 1);
  }
  return out;
}
