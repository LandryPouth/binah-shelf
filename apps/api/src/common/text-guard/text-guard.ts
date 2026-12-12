/**
 * The contact-details guard (story 14-02): a text a
 * seller publishes holds no HTML, link, email or phone number, so readers order on Binah. The API
 * decides; `apps/web/lib/plain-text-guard.ts` only warns while typing, with the same rule, both
 * held together by `TEXT_GUARD_CASES` of `@binah/shared`.
 *
 * Book-specific allowances: an ISBN with a valid check digit is not a phone (a 13-digit one
 * anywhere, a 10-digit one after « ISBN » or in its four hyphenated groups); pieces joined by
 * « , » are one number, a year or a date splitting the list (« Tome 12, 2019, 352 pages »); shop
 * hours (« 08.00-12.00 / 14.00-18.00 »), dates (« 24/12/2024 ») and tomes (« 1.2.3 ») are not a
 * phone.
 */
export type TextGuardReason = 'html' | 'email' | 'link' | 'phone' | 'tooLong';

export type TextGuardResult = { ok: true; value: string } | { ok: false; reason: TextGuardReason };

export type TextGuardOptions = {
  max: number;
  /** Keeps line breaks (paragraphs); otherwise they become spaces. */
  multiline?: boolean;
  /** The kinds of contact detail looked for; all of them when left out. */
  kinds?: readonly ContactKind[];
};


const HTML = /<\s*[a-z!/?]/i;
// Every quantifier is bounded, so a long text costs linear time, never quadratic (review round 2).
const EMAIL = /[^\s@<>]{1,64}@[^\s@<>]{1,255}\.[a-z]{2,}/i;
// « page237 @ gmail . com »: spaces around « @ » and the dot.
const EMAIL_SPACED = /[^\s@<>]{1,64}\s{0,3}@\s{0,3}[a-z0-9-]{1,63}\s{0,3}\.\s{0,3}(?:com|cm|fr|net|org|io|co|me)\b/i;
// « écrivez page237@gmail »: a mail provider without its domain.
const EMAIL_PROVIDER = /@\s{0,3}(?:gmail|yahoo|hotmail|outlook|icloud|live|ymail|protonmail|proton)\b/i;
const LINK_SCHEME = /\b(?:https?|ftp):\/\/|\bwww\./i;
// Bare domains (« monsite.cm », « wa.me/… »): the list keeps « Bonjour.Merci » from being a link.
const LINK_DOMAIN =
  /\b[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){0,8}\.(?:com|cm|net|org|fr|io|co|me|app|info|biz|shop|site|online|link|ly|tv|xyz|be|ch|de|uk|us|ca|africa|ee|store|blog|dev|ng|page|gg|pro|ci|sn|gl|do|to|ai)\b/i;
// « goo.gl/abc », « monsite.xyz/page »: a word that looks like a domain, followed by a path.
const LINK_PATH = /\b[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){0,8}\.[a-z]{2,12}\/[a-z0-9_]/i;
// « instagram : @page237 », « facebook/page237 »: a handle on a social network.
const SOCIAL_HANDLE =
  /\b(?:instagram|insta|ig|tiktok|facebook|fb|snapchat|snap|telegram|twitter|threads|youtube|whatsapp|x)\b[^\p{L}\p{N}]{0,4}@[\w.]{2,30}|\b(?:instagram|insta|tiktok|facebook|fb|snapchat|snap|telegram|twitter|threads|youtube)\s{0,2}\/\s{0,2}[\w.]{2,30}/iu;
const COUNTRY_PREFIX = /(?:\+|\b00)\s*237/;
// Digits joined by any short run (1 to 3 characters) of what is neither a letter nor a digit:
// spaces, dots, dashes, « ; », « # », « = »… (review round 2). The scan text has every dash as « - ».
const DIGIT_RUN = /\+?\d(?:[^\p{L}\p{N}]{0,3}\d)*/gu;
// Inside a run, a list separator: « ; », a line break, or a comma with a space on one side
// (« 699, 12, 34, 56 » is one number written in pieces). « 12,000,000 » stays one piece.
const LIST_SEPARATOR = /\s*[;\n]\s*|\s*,\s+|\s+,\s*/;
const MIN_PHONE_DIGITS = 8;
// An amount (« 450 000 000 FCFA ») is not a phone.
const CURRENCY_AFTER = /^\s{0,3}(?:fcfa|f\b|xaf|xof|f\s?cfa|cfa|€|eur|\$|usd)/i;
// « 450 000 », « 1.200.000 »: thousand groups, the only shape an amount takes.
const THOUSANDS = /^\d{1,3}(?:[ .,]\d{3})+$/;
// « 2019-2024 », « (1802-1885) »: years are not a phone, an author's dates included.
const YEARS_ONLY = /^(?:(?:1[5-9]|20)\d{2}\D+)*(?:1[5-9]|20)\d{2}$/;
// « 300 000 - 400 000 »: a range of amounts, each end in thousand groups.
const RANGE_SEPARATOR = /\s*[-/]\s*/;
// An amount long enough to pass for a phone is round to the thousand.
const ROUND_THOUSAND = /[ .,]000$/;
// A price in a list (« 3 500, 4 500 F ») is round to the fifty.
const ROUND_PRICE = /[05]0$/;
// « 08.00 », « 19:00 »: one time of the day, HH.MM or HH:MM.
const TIME = /^(?:[01]?\d|2[0-3])[.:][0-5]\d$/;
// « 24/12/2024 », « 24.12.2024 - 02.01.2025 », « 2024-12-24 »: dates, or a range of dates.
const DATE = '(?:(?:0?[1-9]|[12]\\d|3[01])[./-](?:0?[1-9]|1[0-2])[./-](?:19|20)\\d{2}|(?:19|20)\\d{2}-(?:0?[1-9]|1[0-2])-(?:0?[1-9]|[12]\\d|3[01]))';
const DATES_ONLY = new RegExp(`^${DATE}(?:\\s*[-/]\\s*${DATE})*$`);
// ISBN-13: 978 or 979 and 10 more digits, hyphens or spaces between them, never inside a longer run.
const ISBN_13 = /(?<!\d[\s.-]?)97[89](?:[-\s]?\d){10}(?![\s.-]?\d)/g;
// ISBN-10, only where a book shows one (review round 2): written whole right after « ISBN »…
const ISBN_10_AFTER_WORD = /isbn(?:-?10)?\s{0,2}:?\s{0,2}\d{9}[\dx](?![\s.-]?\d)/gi;
// … or in its four groups (« 2-07-036822-X »), with spaces only after « ISBN ».
const ISBN_10_GROUPS = /(?<!\d[\s.-]?)(isbn(?:-?10)?\s{0,2}:?\s{0,2})?\d{1,5}([-\s])\d{1,7}\2\d{1,7}\2[\dx](?![\s.-]?\d)/gi;

function isAmount(run: string): boolean {
  return run.split(RANGE_SEPARATOR).every((part) => THOUSANDS.test(part) && ROUND_THOUSAND.test(part));
}

function validIsbn13(digits: string): boolean {
  if (digits.length !== 13) return false;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) sum += Number(digits[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10 === Number(digits[12]);
}

function validIsbn10(chars: string): boolean {
  if (chars.length !== 10) return false;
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
    .replace(ISBN_10_AFTER_WORD, (m) => (validIsbn10(m.slice(-10)) ? 'isbn' : m))
    .replace(ISBN_10_GROUPS, (m, word: string | undefined, separator: string) => {
      const number = m.slice(word?.length ?? 0);
      if (!word && separator !== '-') return m;
      return validIsbn10(number.replace(/[-\s]/g, '')) ? 'isbn' : m;
    });
}

/** « 1.2.3.4.5.6.7.8 », « tomes 1, 2, 3 »: consecutive numbers count tomes, never a phone. */
function consecutive(parts: string[]): boolean {
  const numbers = parts.map(Number);
  return numbers.length > 1 && numbers.every((n, i) => i === 0 || n === (numbers[i - 1] ?? NaN) + 1);
}

/** « 08.00-19.00 », « 08.00-12.00 / 14.00-18.00 »: one or two opening ranges, in the order of the day. */
function isOpeningHours(run: string): boolean {
  const times = run.split(RANGE_SEPARATOR);
  if ((times.length !== 2 && times.length !== 4) || !times.every((time) => TIME.test(time))) return false;
  const minutes = times.map((time) => {
    const [hours, mins] = time.split(/[.:]/).map(Number);
    return (hours ?? 0) * 60 + (mins ?? 0);
  });
  return minutes.every((m, i) => i === 0 || m > (minutes[i - 1] ?? Infinity));
}

function isYearOrDate(piece: string): boolean {
  return YEARS_ONLY.test(piece) || DATES_ONLY.test(piece);
}

/** One piece of a run: a phone unless it is short, years, hours, dates, tomes or a priced amount. */
function pieceIsPhone(piece: string, after: string): boolean {
  const digits = piece.replace(/\D/g, '');
  if (digits.length < MIN_PHONE_DIGITS) return false;
  if (isYearOrDate(piece) || isOpeningHours(piece)) return false;
  if (consecutive(piece.split(/\D+/))) return false;
  if (isAmount(piece) && CURRENCY_AFTER.test(after)) return false;
  return true;
}

/** Pieces read one after the other as one number: enough digits, not amounts, not counted tomes. */
function segmentIsPhone(segment: string[]): boolean {
  if (segment.length < 2) return false;
  if (segment.join('').replace(/\D/g, '').length < MIN_PHONE_DIGITS) return false;
  if (segment.every((piece) => isAmount(piece))) return false;
  return !consecutive(segment.map((piece) => piece.replace(/\D/g, '')));
}

/**
 * A list of pieces (« 699, 12, 34, 56 ») reads as one number. A year or a date splits it
 * (« Tome 12, 2019, 352 pages »): each stretch between them is judged on its own, so a year put
 * first hides nothing (review round 2). Round amounts and priced lists (« 3 500, 4 500 F ») pass.
 */
function listIsPhone(pieces: string[], after: string): boolean {
  if (pieces.length < 2) return false;
  if (pieces.every((piece) => THOUSANDS.test(piece) && ROUND_PRICE.test(piece)) && CURRENCY_AFTER.test(after)) return false;
  let segment: string[] = [];
  for (const piece of pieces) {
    if (isYearOrDate(piece)) {
      if (segmentIsPhone(segment)) return true;
      segment = [];
    } else segment.push(piece);
  }
  return segmentIsPhone(segment);
}

function looksLikePhone(text: string): boolean {
  if (COUNTRY_PREFIX.test(text)) return true;
  const scanned = withoutIsbns(text);
  for (const match of scanned.matchAll(DIGIT_RUN)) {
    const end = (match.index ?? 0) + match[0].length;
    const after = scanned.slice(end, end + 12);
    const pieces = match[0].split(LIST_SEPARATOR);
    if (pieces.some((piece, i) => pieceIsPhone(piece, i === pieces.length - 1 ? after : ''))) return true;
    if (listIsPhone(pieces, after)) return true;
  }
  return false;
}

// Dingbat digits NFKC keeps as they are: ❶ ➀ ➊ (1 to 10), ⓫ (11 to 20), ⓵ (1 to 10), ⓿ 🄋 🄌 (0).
const DINGBAT_DIGITS = /[❶-➓⓫-⓿\u{1F10B}\u{1F10C}]/gu;

function dingbatValue(c: string): string {
  const code = c.codePointAt(0) ?? 0;
  if (code >= 0x2776 && code <= 0x2793) return String(((code - 0x2776) % 10) + 1);
  if (code >= 0x24eb && code <= 0x24f4) return String(code - 0x24eb + 11);
  if (code >= 0x24f5 && code <= 0x24fe) return String(code - 0x24f5 + 1);
  return '0';
}

/** Any decimal digit (Arabic-Indic « ٦ », Devanagari « ६ »…) as its ASCII digit: Unicode keeps them in rows of ten. */
function asciiDigit(c: string): string {
  const code = c.codePointAt(0) ?? 0;
  if (code < 0x80) return c;
  let zero = code;
  while (code - zero < 60 && /\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero -= 1;
  return String((code - zero) % 10);
}

/**
 * The text the guard reads, never the one stored: accents under digits dropped (NFKD), every
 * dash a « - », « · » a separator, other full stops a « . », blank fillers a space, every digit
 * ASCII.
 */
function scanText(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[\p{Pd}−·•]/gu, '-')
    .replace(/[。｡．⸳․]/g, '.')
    .replace(/[\p{Zs}⠀ㅤﾠᅟᅠ]/gu, ' ')
    .replace(DINGBAT_DIGITS, dingbatValue)
    .replace(/\p{Nd}/gu, asciiDigit);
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

export type ContactKind = 'html' | 'email' | 'link' | 'phone';

/** Every kind of contact detail, in the order they are looked for. */
export const CONTACT_KINDS: readonly ContactKind[] = ['html', 'email', 'link', 'phone'];

/**
 * The first contact detail the scan text holds among `kinds`, in the order html, email, link,
 * phone. A field may look for some only: the shop name allows a domain-like word (« Librairie.cm »).
 */
function contactIn(scan: string, kinds: readonly ContactKind[] = CONTACT_KINDS): ContactKind | null {
  if (kinds.includes('html') && HTML.test(scan)) return 'html';
  if (kinds.includes('email') && (EMAIL.test(scan) || EMAIL_SPACED.test(scan) || EMAIL_PROVIDER.test(scan))) return 'email';
  if (kinds.includes('link') && (LINK_SCHEME.test(scan) || LINK_DOMAIN.test(scan) || LINK_PATH.test(scan) || SOCIAL_HANDLE.test(scan))) return 'link';
  if (kinds.includes('phone') && looksLikePhone(scan)) return 'phone';
  return null;
}

function codePoints(text: string): number {
  let count = 0;
  for (const _ of text) count += 1;
  return count;
}

export function checkPlainText(value: string, { max, multiline = false, kinds = CONTACT_KINDS }: TextGuardOptions): TextGuardResult {
  const text = normalize(value, multiline);
  const reason = contactIn(scanText(text), kinds);
  if (reason) return { ok: false, reason };
  if (codePoints(text) > max) return { ok: false, reason: 'tooLong' };
  return { ok: true, value: text };
}
