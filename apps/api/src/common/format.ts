/**
 * The dates and prices the API writes into a message or an email (story 12-03). The rules are
 * `packages/shared/src/format.ts`; the API's build cannot load that package at run time, so this
 * is its copy, held equal by `format.spec.ts` over the shared module's own outputs. Douala's
 * zone is pinned here: servers run in UTC.
 */

const APP_TIME_ZONE = 'Africa/Douala';
/** Douala is UTC+1, with no summer time. */
const APP_UTC_OFFSET_MS = 3_600_000;

/** « 2027-01-02 »: the day it is in Douala at `at`. */
export function doualaDay(at: Date): string {
  return new Date(at.getTime() + APP_UTC_OFFSET_MS).toISOString().slice(0, 10);
}
const NARROW_NO_BREAK_SPACE = ' ';
const NO_BREAK_SPACE = ' ';

type When = string | number | Date;

/** `en` for English, `fr` for anything else. */
function tagOf(locale: string): string {
  return locale === 'en' ? 'en-GB' : 'fr-FR';
}

/** `fr` « 7 500 », `en` « 7,500 »: a whole number of XAF. */
function priceDigits(locale: string, xaf: number): string {
  if (!Number.isInteger(xaf)) throw new RangeError(`formatPrice expects a whole number of XAF, received ${xaf}`);
  const grouped = Math.abs(xaf)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, locale === 'en' ? ',' : NARROW_NO_BREAK_SPACE);
  return `${xaf < 0 ? '-' : ''}${grouped}`;
}

/** `fr` « 7 500 F », `en` « 7,500 FCFA ». */
export function formatPrice(locale: string, xaf: number): string {
  return locale === 'en' ? `${priceDigits('en', xaf)}${NO_BREAK_SPACE}FCFA` : `${priceDigits('fr', xaf)}${NARROW_NO_BREAK_SPACE}F`;
}

const cache = new Map<string, Intl.DateTimeFormat>();

function dateFormat(locale: string, options: Intl.DateTimeFormatOptions, timeZone = APP_TIME_ZONE): Intl.DateTimeFormat {
  const key = `${tagOf(locale)}|${timeZone}|${JSON.stringify(options)}`;
  let format = cache.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(tagOf(locale), { ...options, timeZone });
    cache.set(key, format);
  }
  return format;
}

/** A date, or a RangeError naming the value, exactly as the shared module's `at()` (review 2 P3). */
function at(value: When): Date {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new RangeError(`not a date: ${String(value)}`);
  return date;
}

/** `fr` « 12 déc. 2026 », `en` « 12 Dec 2026 »: the day in Douala. */
export function formatDate(locale: string, value: When): string {
  return dateFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(at(value));
}

/** `fr` « 12 déc. 2026, 00:30 », `en` « 12 Dec 2026, 00:30 », at Douala's time. */
export function formatDateTime(locale: string, value: When): string {
  const time = dateFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at(value));
  return `${formatDate(locale, value)}, ${time}`;
}

/** A calendar day `YYYY-MM-DD` as the day it names: `fr` « 26 déc. », `en` « 26 Dec ». */
export function formatCalendarDay(locale: string, day: string): string {
  return dateFormat(locale, { day: 'numeric', month: 'short' }, 'UTC').format(new Date(`${day}T00:00:00Z`));
}

/** A language's name in the page's language, capitalised: `fr` « Anglais », `en` « English ». */
export function languageName(locale: string, code: string): string {
  let name = code;
  try {
    name = new Intl.DisplayNames([tagOf(locale)], { type: 'language' }).of(code) ?? code;
  } catch {
    // An invalid code (`Intl` throws): the code itself.
  }
  return name.charAt(0).toLocaleUpperCase(tagOf(locale)) + name.slice(1);
}

/** The name as a sentence writes it: French in lower case (« en anglais »), English keeps its capital. */
export function languageInSentence(locale: string, code: string): string {
  const name = languageName(locale, code);
  return locale === 'en' ? name : name.toLocaleLowerCase('fr-FR');
}

/**
 * The short form of a chosen copy (story 15-15): its title, then its language only when it differs
 * from the language of the sentence, and its quantity above one: « Deep Work (anglais, ×2) ». An
 * unknown or absent language says nothing. The title is never translated.
 */
export function copyTitle(locale: string, title: string, language: string | null | undefined, quantity = 1): string {
  const own = locale === 'en' ? 'en' : 'fr';
  const said = [language && language !== own ? languageInSentence(own, language) : null, quantity > 1 ? `×${quantity}` : null].filter(Boolean);
  return said.length ? `${title} (${said.join(', ')})` : title;
}
