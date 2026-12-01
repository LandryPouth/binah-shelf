/**
 * The shop's phone (story 03-02), as the web form checks it before asking a code. The API
 * enforces the same rule (`apps/api/src/phone-verification/phone-number.ts`; its
 * phone-number.spec.ts checks they agree): Cameroon, 9 digits starting with 6 or 2, typed with
 * spaces, dots, dashes, `+237`, `00237` or `237`.
 */
export const PHONE_CODE_RULES = {
  /** Digits of a code. */
  codeLength: 6,
  /** A code lives this long (« Valide 10 minutes. »). */
  validMinutes: 10,
  /** « Renvoyer » after this many seconds. */
  resendAfterSeconds: 60,
  /** Codes an hour per account. */
  codesPerHour: 3,
} as const;

const MAX_TYPED_LENGTH = 32;
const SEPARATORS = /[\s.()-]/g;
const NATIONAL = /^[26][0-9]{8}$/;

/** A typed Cameroon number as E.164 (`+237699124021`), or null. */
export function normalizeCameroonPhone(typed: string): string | null {
  if (typeof typed !== 'string' || typed.length > MAX_TYPED_LENGTH) return null;
  let digits = typed.replace(SEPARATORS, '');
  if (digits.startsWith('+237')) digits = digits.slice(4);
  else if (digits.startsWith('00237')) digits = digits.slice(5);
  else if (digits.length === 12 && digits.startsWith('237')) digits = digits.slice(3);
  return NATIONAL.test(digits) ? `+237${digits}` : null;
}

/** `+237699124021` → `+237 6 99 12 40 21`, as the boards write a full number. */
export function formatCameroonPhone(phoneE164: string): string {
  const match = /^\+237([0-9])([0-9]{2})([0-9]{2})([0-9]{2})([0-9]{2})$/.exec(phoneE164);
  return match ? `+237 ${match.slice(1).join(' ')}` : phoneE164;
}
