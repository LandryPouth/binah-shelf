/** Longer than any honest way of typing a Cameroon number: refused before any scan. */
const MAX_TYPED_LENGTH = 32;

/** Separators a person types or pastes: spaces (any width), dots, dashes, parentheses. */
const SEPARATORS = /[\s.()-]/g;

/** The national part: 9 digits, starting with 6 (mobile) or 2 (fixed). ASCII digits only. */
const NATIONAL = /^[26][0-9]{8}$/;

/**
 * A typed Cameroon number as E.164 (`+237699124021`), or null. `6 99 12 40 21`,
 * `+237 699…`, `00237 699…` and `237699…` are the same number. Any other country, length or
 * first digit is refused (story 03-02: Cameroon only at launch).
 */
export function normalizeCameroonPhone(typed: string): string | null {
  if (typeof typed !== 'string' || typed.length > MAX_TYPED_LENGTH) return null;
  let digits = typed.replace(SEPARATORS, '');
  if (digits.startsWith('+237')) digits = digits.slice(4);
  else if (digits.startsWith('00237')) digits = digits.slice(5);
  else if (digits.length === 12 && digits.startsWith('237')) digits = digits.slice(3);
  return NATIONAL.test(digits) ? `+237${digits}` : null;
}

/**
 * First digits of the mobile numbers known to be MTN's and Orange's (Google's libphonenumber, carrier
 * data for 237, read on 30/12/2026). A range nobody attributes for sure (62, 66, 684, 685…) is in neither.
 */
const MTN = /^6(?:7\d|5[0-4]|8[0-3])\d{6}$/;
const ORANGE = /^6(?:9\d|5[5-9]|8[6-9]|40)\d{6}$/;

/** Whose number a paying number is (9 digits, no prefix), or null: not known, which refuses nothing. */
export function operatorOf(msisdn: string): 'MTN' | 'ORANGE' | null {
  if (ORANGE.test(msisdn)) return 'ORANGE';
  return MTN.test(msisdn) ? 'MTN' : null;
}
