/**
 * The contact-details guard (story 14-02): a text a
 * seller publishes holds no HTML, link, email or phone number, so readers order on Binah. The API
 * decides; `apps/web/lib/plain-text-guard.ts` only warns while typing, with the same rule, both
 * held together by `TEXT_GUARD_CASES` of `@binah/shared`.
 *
 * Book-specific allowances: an ISBN (10 or 13, valid check digit) is not a phone; pieces
 * joined by « , » are one number unless a piece is a year (« Tome 12, 2019, 352 pages »); shop
 * hours (« 08.00-19.00 »), dates (« 24/12/2024 ») and tomes (« 1.2.3 ») are not a phone.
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
  /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|cm|net|org|fr|io|co|me|app|info|biz|shop|site|online|link|ly|tv|xyz|be|ch|de|uk|us|ca|africa|ee|store|blog|dev|ng|page|gg|pro)\b/i;
const COUNTRY_PREFIX = /(?:\+|\b00)\s*237/;
// Digits joined by the usual separators (space, dot, dash, brackets, slash, underscore, colon,
// plus, bar, star, a comma not followed by a space). The scan text has every dash as « - ».
const DIGIT_RUN = /\+?\d(?:(?:[\d\s.\-()/_:+|*]|,(?!\s))*\d)?/g;
// Between two runs, only « , »: « 699, 12, 34, 56 » is one number written in pieces.
const COMMA_GAP = /^,\s+$/;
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
// « 08.00-19.00 », « 08:00-19:00 »: opening hours, each time HH.MM or HH:MM.
const TIMES_ONLY = /^(?:[01]?\d|2[0-3])[.:][0-5]\d(?:\s*[-/]\s*(?:[01]?\d|2[0-3])[.:][0-5]\d)*$/;
// « 24/12/2024 », « 24.12.2024 - 02.01.2025 », « 2024-12-24 »: dates, or a range of dates.
const DATE = '(?:(?:0?[1-9]|[12]\\d|3[01])[./-](?:0?[1-9]|1[0-2])[./-](?:19|20)\\d{2}|(?:19|20)\\d{2}-(?:0?[1-9]|1[0-2])-(?:0?[1-9]|[12]\\d|3[01]))';
const DATES_ONLY = new RegExp(`^${DATE}(?:\\s*[-/]\\s*${DATE})*$`);
const YEAR = /^(?:19|20)\d{2}$/;
// ISBN candidates: 13 digits (978/979) or 10 (last may be X), hyphens or spaces between digits.
const ISBN_13 = /(?<![\d-])97[89](?:[-\s]?\d){10}(?![\d-])/g;
const ISBN_10 = /(?<![\d-])\d(?:[-\s]?\d){8}[-\s]?[\dXx](?![\d-])/g;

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
    .replace(ISBN_10, (m) => (validIsbn10(m.replace(/[-\s]/g, '')) ? 'isbn' : m));
}

/** « 1.2.3.4.5.6.7.8 », « tomes 1, 2, 3 »: consecutive numbers count tomes, never a phone. */
function consecutive(parts: string[]): boolean {
  const numbers = parts.map(Number);
  return numbers.length > 1 && numbers.every((n, i) => i === 0 || n === (numbers[i - 1] ?? NaN) + 1);
}

/** One run of digits: a phone unless it is short, years, hours, dates, tomes or a priced amount. */
function runIsPhone(run: string, after: string): boolean {
  const digits = run.replace(/\D/g, '');
  if (digits.length < MIN_PHONE_DIGITS) return false;
  if (YEARS_ONLY.test(run) || TIMES_ONLY.test(run) || DATES_ONLY.test(run)) return false;
  if (consecutive(run.split(/\D+/))) return false;
  if (isAmount(run) && CURRENCY_AFTER.test(after)) return false;
  return true;
}

/**
 * Runs joined by « , » read as one number (« 699, 12, 34, 56 »), unless a piece is a year or a
 * date (« Tome 12, 2019, 352 pages »), every piece is a round amount, or the pieces count tomes.
 */
function chainIsPhone(chain: string[]): boolean {
  if (chain.length < 2) return false;
  const digits = chain.join('').replace(/\D/g, '');
  if (digits.length < MIN_PHONE_DIGITS) return false;
  if (chain.some((part) => YEAR.test(part) || YEARS_ONLY.test(part) || DATES_ONLY.test(part))) return false;
  // « 150 000, 200 000 » lists round amounts.
  if (chain.every((part) => isAmount(part))) return false;
  return !consecutive(chain.map((part) => part.replace(/\D/g, '')));
}

function looksLikePhone(text: string): boolean {
  if (COUNTRY_PREFIX.test(text)) return true;
  const scanned = withoutIsbns(text);
  let chain: string[] = [];
  let chainEnd = -1;
  for (const match of scanned.matchAll(DIGIT_RUN)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const run = match[0].trim();
    if (runIsPhone(run, scanned.slice(end))) return true;
    chain = chainEnd >= 0 && COMMA_GAP.test(scanned.slice(chainEnd, start)) ? [...chain, run] : [run];
    chainEnd = end;
    if (chainIsPhone(chain)) return true;
  }
  return false;
}

/**
 * The text the guard reads, never the one stored: accents under digits dropped (NFKD), every
 * dash a « - », « · » a separator, ideographic full stops a « . ».
 */
function scanText(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[\p{Pd}\u2212\u00B7\u2022]/gu, '-')
    .replace(/[\u3002\uFF61\uFF0E]/g, '.');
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
  const scan = scanText(text);
  if (HTML.test(scan)) return { ok: false, reason: 'html' };
  if (EMAIL.test(scan)) return { ok: false, reason: 'email' };
  if (LINK_SCHEME.test(scan) || LINK_DOMAIN.test(scan)) return { ok: false, reason: 'link' };
  if (looksLikePhone(scan)) return { ok: false, reason: 'phone' };
  if (codePoints(text) > max) return { ok: false, reason: 'tooLong' };
  return { ok: true, value: text };
}
