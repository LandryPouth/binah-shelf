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
// « page237 arobase gmail point com », « page237 [at] gmail », « page237 at gmail dot com » (review round 3).
const EMAIL_WORDED =
  /[[(]\s{0,2}(?:at|arr?obase|@)\s{0,2}[\])]|\barr?obase\b|\bat\s{1,3}(?:gmail|yahoo|hotmail|outlook|icloud|ymail|protonmail|proton)\b/i;
const LINK_SCHEME = /\b(?:h(?:tt|xx)ps?|ftp):\/\/|\bwww\./i;
// Bare domains (« monsite.cm », « wa.me/… »): the list keeps « Bonjour.Merci » from being a link.
const LINK_DOMAIN =
  /\b[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){0,8}\.(?:com|cm|net|org|fr|io|co|me|app|info|biz|shop|site|online|link|ly|tv|xyz|be|ch|de|uk|us|ca|africa|ee|store|blog|dev|ng|page|gg|pro|ci|sn|gl|do|to|ai|club|website|tk|ml|ga|cf|gq)\b/i;
// « goo.gl/abc », « monsite.xyz/page »: a word that looks like a domain, followed by a path.
const LINK_PATH = /\b[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){0,8}\.[a-z]{2,12}\/[a-z0-9_]/i;
// « monsite . cm », « monsite[.]cm », « monsite dot cm »: a dot written so a link is not seen (review round 3).
// Review round 4: a space before the dot is enough (« monsite .cm »; French puts none there), a space
// after it only before « cm », « com » or « fr » (« Très propre. Net » stays a sentence), and a short-link
// ending followed by a path (« t . me / page237 », « bit . ly / abc »).
const LINK_HIDDEN_DOT =
  /\b[a-z0-9-]{2,63}\s{0,2}(?:\[\s?(?:\.|dot|point)\s?\]|\(\s?(?:\.|dot|point)\s?\)|\s\.\s?|\s(?:dot|point)\s)\s{0,2}(?:com|cm|net|org|fr|io|shop|site|online|store|xyz|club|website|africa|app|biz|blog)\b|\b[a-z0-9-]{2,63}\.\s(?:com|cm|fr)\b|\b[a-z0-9-]{1,63}\s{0,2}(?:\[\s?(?:\.|dot|point)\s?\]|\(\s?(?:\.|dot|point)\s?\)|\s\.\s?|\.\s|\s(?:dot|point)\s)\s{0,2}(?:me|ly|gl|ee|cm|com|net|org|fr|io|co|to|gg)\s{0,2}\/\s{0,2}[a-z0-9_]/i;
// « instagram : @page237 », « facebook/page237 »: a handle on a social network.
const SOCIAL_HANDLE =
  /\b(?:instagram|insta|ig|tiktok|facebook|fb|snapchat|snap|telegram|tg|twitter|threads|youtube|whatsapp|wa|x)\b[^\p{L}\p{N}]{0,4}@\s?[\w.]{2,30}|\b(?:instagram|insta|tiktok|facebook|fb|snapchat|snap|telegram|twitter|threads|youtube)\s{0,2}\/\s{0,2}[\w.]{2,30}/iu;
// « Instagram : page237 », « ig page_237 »: a network's name, then a handle with a digit or « _ » (review round 3).
const SOCIAL_HANDLE_BARE =
  /\b(?:instagram|insta|ig|tiktok|facebook|fb|snapchat|snap|telegram|tg|twitter|threads|youtube|whatsapp|wa)\b\s{0,2}:?\s{0,2}(?=[a-z0-9._]{0,29}[a-z])(?=[a-z0-9._]{0,29}[\d_])[a-z0-9._]{3,30}/i;

/*
 * Phones (review round 3 rebuilt the rule): a run of digits is read whole, whatever short run of
 * punctuation, spaces or symbols sits between them, as its « skeleton » (its digits one after the
 * other). What a book is described with (ISBN, years, dates, hours, prices, counted tomes) is
 * marked exempt. The run is a phone when
 *   - 9 digits or more follow one another with none of them exempt (a number of any country), or
 *   - 9 digits in a row form a Cameroonian number (62–69 mobile, 222–244 landline) and at least 5 of
 *     them are not exempt, whatever exempt digits they run into (« 6, 2019, 3456 », « 1969, 912, 34, 56 »).
 * An exemption therefore never hides a Cameroonian number made mostly of what the seller wrote,
 * while a year next to a count (« 2023 - 2024 - 1200 exercices ») stays a description.
 */
const COUNTRY_PREFIX = /(?:\+|\b00)\s*237/;
// Digits joined by up to 8 characters that are neither a letter nor a digit: spaces, dots, dashes,
// brackets, emoji… The scan text has every dash as « - » and repeated punctuation as one character.
const DIGIT_RUN = /\+?\d(?:[^\p{L}\p{N}]{0,8}\d)*/gu;
const REPEATED_PUNCTUATION = /([^\p{L}\p{N}\s])\1+/gu;
// Inside a run, a list separator: « ; », a line break, or a comma with a space on one side
// (« 699, 12, 34, 56 » is one number written in pieces). « 12,000,000 » stays one piece.
// Review round 4: a colon followed by a space (« Rentrée 2024-2025 : 300 000 FCFA »); « 19:00 » has none.
const LIST_SEPARATOR = /\s*[;\n]\s*|\s*,\s+|\s+,\s*|\s*:\s+/;
const PHONE_DIGITS = 9;
const CAMEROON_NUMBER = /^(?:6[2-9]|2[2-4])\d{7}$/;
// How many of a Cameroonian number's 9 digits must be the seller's own (not exempt) for it to count.
const OWN_DIGITS = 5;
// An amount (« 450 000 000 FCFA ») is not a phone.
const CURRENCY_AFTER = /^\s{0,3}(?:fcfa|f\b|xaf|xof|f\s?cfa|cfa|€|eur|\$|usd)/i;
// « 450 000 », « 1.200.000 »: thousand groups.
const THOUSANDS = /^\d{1,3}(?:[ .,]\d{3})+$/;
// « 15000 », « 2500 »: an amount written without groups (review round 3).
const PLAIN_AMOUNT = /^\d{3,7}$/;
// « 2019-2024 », « (1802-1885) »: years are not a phone, an author's dates included.
const YEAR = /^(?:1[5-9]|20)\d{2}$/;
const YEARS_ONLY = /^(?:(?:1[5-9]|20)\d{2}\D+)*(?:1[5-9]|20)\d{2}$/;
// « 300 000 - 400 000 », « 2000 / 3000 / 5000 »: a range or a row of amounts.
const RANGE_SEPARATOR = /\s*[-/]\s*/;
// An amount long enough to pass for a phone is round to the thousand.
const ROUND_THOUSAND = /[ .,]000$/;
// A price (« 3 500 », « 2500 ») is round to the fifty.
const ROUND_PRICE = /[05]0$/;
// « 08.00 », « 19:00 »: one time of the day, HH.MM or HH:MM.
const TIME = /^(?:[01]?\d|2[0-3])[.:][0-5]\d$/;
// « 24/12/2024 », « 24.12.2024 - 02.01.2025 », « 2024-12-24 »: dates, or a range of dates.
const DATE = '(?:(?:0?[1-9]|[12]\\d|3[01])[./-](?:0?[1-9]|1[0-2])[./-](?:19|20)\\d{2}|(?:19|20)\\d{2}-(?:0?[1-9]|1[0-2])-(?:0?[1-9]|[12]\\d|3[01]))';
const DATES_ONLY = new RegExp(`^${DATE}(?:\\s*[-/]\\s*${DATE})*$`);
const DATE_IN_TEXT = new RegExp(`(?<!\\d)${DATE}(?!\\d)`, 'g');
// ISBN-13: 978 or 979 and 10 more digits, hyphens or spaces between them, never inside a longer run.
// Review round 4: also the EAN printed under the barcode (« 9 782070 368228 »).
const ISBN_13 = /(?<!\d[\s.-]?)9[-\s]?7[89](?:[-\s]?\d){10}(?![\s.-]?\d)/g;
// ISBN-10, only right after « ISBN » (review round 3): whole, or in its four groups (« 2-07-036822-X »).
const ISBN_10_WHOLE = /isbn(?:-?10)?\s{0,2}:?\s{0,2}\d{9}[\dx](?![\s.-]?\d)/gi;
const ISBN_10_GROUPS = /isbn(?:-?10)?\s{0,2}:?\s{0,2}(\d{1,5}([-\s])\d{1,7}\2\d{1,7}\2[\dx])(?![\s.-]?\d)/gi;
// An ISBN whose digits hold a Cameroonian mobile is read as one, check digit or not (review round 3).
// Review round 4: every Cameroonian mobile prefix, 62 to 69 (a few 978-62x ISBNs are refused with it).
const MOBILE_IN_ISBN = /6[2-9]\d{7}/;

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

function isbn10(number: string): boolean {
  const chars = number.replace(/[-\s]/g, '');
  return validIsbn10(chars) && !MOBILE_IN_ISBN.test(chars);
}

/** Each ISBN with a valid check digit and no mobile number inside becomes a word, out of the phone scan. */
function withoutIsbns(text: string): string {
  return text
    .replace(ISBN_13, (m) => {
      const digits = m.replace(/\D/g, '');
      return validIsbn13(digits) && !MOBILE_IN_ISBN.test(digits.slice(3)) ? 'isbn' : m;
    })
    .replace(ISBN_10_WHOLE, (m) => (isbn10(m.slice(-10)) ? 'isbn' : m))
    .replace(ISBN_10_GROUPS, (m, number: string) => (isbn10(number) ? 'isbn' : m));
}

/** « 1.2.3.4.5.6.7.8 », « tomes 1, 2, 3 »: consecutive numbers count tomes, never a phone. */
function consecutive(parts: string[]): boolean {
  const numbers = parts.map(Number);
  return numbers.length > 1 && numbers.every((n, i) => i === 0 || n === (numbers[i - 1] ?? NaN) + 1);
}

/** « 08.00-19.00 », « 08.00-12.00 / 14.00-18.00 »: one or two opening ranges, in the order of the day. */
function isOpeningHours(piece: string): boolean {
  const times = piece.split(RANGE_SEPARATOR);
  if ((times.length !== 2 && times.length !== 4) || !times.every((time) => TIME.test(time))) return false;
  const minutes = times.map((time) => {
    const [hours, mins] = time.split(/[.:]/).map(Number);
    return (hours ?? 0) * 60 + (mins ?? 0);
  });
  return minutes.every((m, i) => i === 0 || m > (minutes[i - 1] ?? Infinity));
}

// Review round 4: an amount's significant digits (without its trailing « 000 » groups) are few; a phone
// with « 000 » appended (« 699 123 456 000 FCFA ») keeps 9 of them, so it is no amount.
const SIGNIFICANT_DIGITS_MAX = 6;
function significantDigits(part: string): number {
  return part.replace(/\D/g, '').replace(/(?:000)+$/, '').length;
}

/** « 450 000 », « 1.200.000 »: thousand groups, round to the thousand, few significant digits. */
function isRoundAmount(part: string): boolean {
  return THOUSANDS.test(part) && ROUND_THOUSAND.test(part) && significantDigits(part) <= SIGNIFICANT_DIGITS_MAX;
}

/** A price: grouped or not, round to the fifty; once it has 9 digits, round to the thousand with few significant digits. */
function isPrice(part: string): boolean {
  if (!THOUSANDS.test(part) && !PLAIN_AMOUNT.test(part)) return false;
  return part.replace(/\D/g, '').length >= PHONE_DIGITS
    ? ROUND_THOUSAND.test(part) && significantDigits(part) <= SIGNIFICANT_DIGITS_MAX
    : ROUND_PRICE.test(part);
}

/** A whole piece a book or a shop is described with: years, dates, hours, counted tomes, priced amounts. */
function pieceIsExempt(piece: string, priced: boolean): boolean {
  if (YEARS_ONLY.test(piece) || DATES_ONLY.test(piece) || isOpeningHours(piece)) return true;
  if (consecutive(piece.split(/\D+/))) return true;
  return priced && piece.split(RANGE_SEPARATOR).every(isPrice);
}

/** A whole list: counted tomes (« 1, 2, 3 »), round amounts, or prices before their currency. */
function listIsExempt(pieces: string[], priced: boolean): boolean {
  if (pieces.length < 2) return false;
  if (consecutive(pieces.map((piece) => piece.replace(/\D/g, '')))) return true;
  if (pieces.every(isRoundAmount)) return true;
  return priced && pieces.every(isPrice);
}

type Digit = { digit: string; exempt: boolean };

/** The run's digits in order, each marked exempt or not. */
function skeleton(run: string, after: string): Digit[] {
  const priced = CURRENCY_AFTER.test(after);
  const pieces = run.split(LIST_SEPARATOR);
  const wholeList = listIsExempt(pieces, priced);
  const digits: Digit[] = [];
  pieces.forEach((piece, i) => {
    const whole = wholeList || pieceIsExempt(piece, priced && i === pieces.length - 1);
    const exempt = Array.from({ length: piece.length }, () => whole);
    for (const match of piece.matchAll(DATE_IN_TEXT)) exempt.fill(true, match.index, match.index + match[0].length);
    for (const match of piece.matchAll(/\d+/g)) {
      if (YEAR.test(match[0])) exempt.fill(true, match.index, match.index + match[0].length);
    }
    for (let c = 0; c < piece.length; c += 1) {
      const char = piece[c] ?? '';
      if (char < '0' || char > '9') continue;
      digits.push({ digit: char, exempt: exempt[c] ?? false });
    }
  });
  return digits;
}

function runIsPhone(digits: Digit[]): boolean {
  let stretch = 0;
  for (let i = 0; i < digits.length; i += 1) {
    const d = digits[i];
    if (!d) continue;
    stretch = d.exempt ? 0 : stretch + 1;
    if (stretch >= PHONE_DIGITS) return true;
    if (i + PHONE_DIGITS > digits.length) continue;
    const window = digits.slice(i, i + PHONE_DIGITS);
    const own = window.filter((x) => !x.exempt).length;
    if (own >= OWN_DIGITS && CAMEROON_NUMBER.test(window.map((x) => x.digit).join(''))) return true;
  }
  return false;
}

function looksLikePhone(text: string): boolean {
  if (COUNTRY_PREFIX.test(text)) return true;
  const scanned = withoutIsbns(text).replace(REPEATED_PUNCTUATION, '$1');
  for (const match of scanned.matchAll(DIGIT_RUN)) {
    const end = (match.index ?? 0) + match[0].length;
    if (runIsPhone(skeleton(match[0], scanned.slice(end, end + 12)))) return true;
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
    .replace(/[\p{Pd}−·•\p{Lm}ᐧ]/gu, '-')
    .replace(/[。｡．⸳․]/g, '.')
    .replace(/[\p{Zs}⠀ㅤﾠᅟᅠ]/gu, ' ')
    .replace(/[ \t]{2,}/g, ' ')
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
  if (kinds.includes('email') && (EMAIL.test(scan) || EMAIL_SPACED.test(scan) || EMAIL_PROVIDER.test(scan) || EMAIL_WORDED.test(scan))) return 'email';
  if (
    kinds.includes('link') &&
    (LINK_SCHEME.test(scan) || LINK_DOMAIN.test(scan) || LINK_PATH.test(scan) || LINK_HIDDEN_DOT.test(scan) || SOCIAL_HANDLE.test(scan) || SOCIAL_HANDLE_BARE.test(scan))
  )
    return 'link';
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
