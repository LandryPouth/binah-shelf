/**
 * The contact-details guard (story 14-02): a text a
 * seller publishes holds no HTML, link, email or phone number, so readers order on Binah. The API
 * decides; `apps/web/lib/plain-text-guard.ts` only warns while typing, with the same rule, both
 * held together by `TEXT_GUARD_CASES` of `@binah/shared`.
 *
 * Book-specific allowances: an ISBN (10 or 13, valid check digit) is not a phone; a
 * comma followed by a space ends a run of digits (« Tome 12, 2019, 352 pages »); shop hours
 * written « 08.00-19.00 » are not a phone.
 */
export type TextGuardReason = 'html' | 'email' | 'link' | 'phone' | 'tooLong';

export type TextGuardResult = { ok: true; value: string } | { ok: false; reason: TextGuardReason };

export type TextGuardOptions = {
  max: number;
  /** Keeps line breaks (paragraphs); otherwise they become spaces. */
  multiline?: boolean;
};

const HTML = /<\s*[a-z!/?]/i;
const EMAIL = /[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}/i;
const LINK_SCHEME = /\b(?:https?|ftp):\/\/|\bwww\./i;
// Bare domains (« monsite.cm », « wa.me/… »): the list keeps « Bonjour.Merci » from being a link.
const LINK_DOMAIN =
  /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|cm|net|org|fr|io|co|me|app|info|biz|shop|site|online|link|ly|tv|xyz|be|ch|de|uk|us|ca|africa)\b/i;
const COUNTRY_PREFIX = /(?:\+|\b00)\s*237/;
// Digits joined by the usual separators (space, dot, dash, brackets, slash, underscore, a comma
// not followed by a space).
const DIGIT_RUN = /\+?\d(?:(?:[\d\s.\-()/_]|,(?!\s))*\d)?/g;
const MIN_PHONE_DIGITS = 8;
// An amount (« 450 000 000 FCFA ») is not a phone.
const CURRENCY_AFTER = /^\s*(?:fcfa|f\b|xaf|xof|f\s?cfa|cfa|€|eur|\$|usd)/i;
// « 450 000 », « 1.200.000 »: thousand groups, the only shape an amount takes.
const THOUSANDS = /^\d{1,3}(?:[ .,]\d{3})+$/;
// « 2019-2024 »: years are not a phone.
const YEARS_ONLY = /^(?:(?:19|20)\d{2}\D+)*(?:19|20)\d{2}$/;
// « 300 000 - 400 000 »: a range of amounts, each end in thousand groups.
const RANGE_SEPARATOR = /\s*[-/]\s*/;
// An amount long enough to pass for a phone is round to the thousand.
const ROUND_THOUSAND = /[ .,]000$/;
// « 08.00-19.00 »: opening hours, each time HH.MM.
const TIMES_ONLY = /^(?:[01]?\d|2[0-3])\.[0-5]\d(?:\s*[-/]\s*(?:[01]?\d|2[0-3])\.[0-5]\d)*$/;
// ISBN candidates: 13 digits (978/979, hyphens or spaces) or 10 (hyphens, last may be X).
const ISBN_13 = /(?<![\d-])97[89](?:[-\s]?\d){10}(?![\d-])/g;
const ISBN_10 = /(?<![\d-])\d(?:-?\d){8}-?[\dXx](?![\d-])/g;

function isAmount(run: string): boolean {
  return run.split(RANGE_SEPARATOR).every((part) => THOUSANDS.test(part) && ROUND_THOUSAND.test(part));
}

function validIsbn13(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < 12; i += 1) sum += Number(digits[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10 === Number(digits[12]);
}

function validIsbn10(chars: string): boolean {
  let sum = 0;
  for (let i = 0; i < 10; i += 1) {
    const c = chars[i];
    const value = c === 'X' || c === 'x' ? (i === 9 ? 10 : NaN) : Number(c);
    sum += value * (10 - i);
  }
  return sum % 11 === 0;
}

/** Each ISBN with a valid check digit becomes a word, so its digits are never read as a phone. */
function withoutIsbns(text: string): string {
  return text
    .replace(ISBN_13, (m) => (validIsbn13(m.replace(/\D/g, '')) ? 'isbn' : m))
    .replace(ISBN_10, (m) => (validIsbn10(m.replace(/-/g, '')) ? 'isbn' : m));
}

function looksLikePhone(text: string): boolean {
  if (COUNTRY_PREFIX.test(text)) return true;
  const scanned = withoutIsbns(text);
  for (const match of scanned.matchAll(DIGIT_RUN)) {
    const digits = match[0].replace(/\D/g, '');
    if (digits.length < MIN_PHONE_DIGITS) continue;
    const after = scanned.slice((match.index ?? 0) + match[0].length);
    const run = match[0].trim();
    if (YEARS_ONLY.test(run) || TIMES_ONLY.test(run)) continue;
    if (isAmount(run) && CURRENCY_AFTER.test(after)) continue;
    return true;
  }
  return false;
}

function normalize(value: string, multiline: boolean): string {
  // NFKC brings full-width digits back to ASCII; format (zero-width, bidi) and control
  // characters have no place in plain text and hide digits.
  const unified = value
    .normalize('NFKC')
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\p{Cf}\u0000-\u0009\u000B-\u001F\u007F]/gu, '');
  const flat = multiline ? unified : unified.replace(/\s*\n\s*/g, ' ');
  return flat.trim();
}

function codePoints(text: string): number {
  let count = 0;
  for (const _ of text) count += 1;
  return count;
}

export function checkPlainText(value: string, { max, multiline = false }: TextGuardOptions): TextGuardResult {
  const text = normalize(value, multiline);
  if (HTML.test(text)) return { ok: false, reason: 'html' };
  if (EMAIL.test(text)) return { ok: false, reason: 'email' };
  if (LINK_SCHEME.test(text) || LINK_DOMAIN.test(text)) return { ok: false, reason: 'link' };
  if (looksLikePhone(text)) return { ok: false, reason: 'phone' };
  if (codePoints(text) > max) return { ok: false, reason: 'tooLong' };
  return { ok: true, value: text };
}
