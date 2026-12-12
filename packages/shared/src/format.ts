import { formatHour } from './delivery.ts';
import { formatXaf, xafDigits } from './money.ts';

/**
 * Every number, price, date and time a screen or an email shows, in the page's language and at
 * Douala's time (story 12-03). Binah Shelf runs in one country: Cameroon keeps UTC+1 all year, so
 * the module takes no time-zone argument (decided in 12-03; a second country brings one). Server and
 * test machines run in UTC: the zone is pinned here, never read from `TZ` or the phone.
 */

/** The app's languages; anything else reads as French (the default locale). */
export type AppLocale = 'fr' | 'en';

/** Douala's zone, the clock of every date the app shows. */
export const APP_TIME_ZONE = 'Africa/Douala';

const NARROW_NO_BREAK_SPACE = ' ';
const NO_BREAK_SPACE = ' ';

/** `en` for English, `fr` for anything else (an unknown locale falls back to the default). */
export function appLocale(locale: string | null | undefined): AppLocale {
  return locale === 'en' ? 'en' : 'fr';
}

/** The BCP 47 tag `Intl` formats with: British English (day before month), French of France. */
function tagOf(locale: string): string {
  return appLocale(locale) === 'en' ? 'en-GB' : 'fr-FR';
}

/**
 * A price in CFA francs: `fr` « 7 500 F » (`formatXaf`, unchanged), `en` « 7,500 FCFA ».
 * XAF has no subunit: the amount must be a whole number.
 */
export function formatPrice(locale: string, xaf: number): string {
  if (appLocale(locale) === 'fr') return formatXaf(xaf);
  return `${priceDigits('en', xaf)}${NO_BREAK_SPACE}FCFA`;
}

/** The amount alone, grouped as the language writes it: `fr` « 7 500 », `en` « 7,500 ». */
export function priceDigits(locale: string, xaf: number): string {
  if (appLocale(locale) === 'fr') return xafDigits(xaf);
  return xafDigits(xaf).split(NARROW_NO_BREAK_SPACE).join(',');
}

/** A whole number in the page's language: `fr` « 1 250 », `en` « 1,250 ». */
export function formatNumber(locale: string, value: number): string {
  return new Intl.NumberFormat(tagOf(locale), { maximumFractionDigits: 0 }).format(value);
}

const cache = new Map<string, Intl.DateTimeFormat>();

function dateFormat(locale: string, options: Intl.DateTimeFormatOptions, timeZone: string = APP_TIME_ZONE): Intl.DateTimeFormat {
  const key = `${tagOf(locale)}|${timeZone}|${JSON.stringify(options)}`;
  let format = cache.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(tagOf(locale), { ...options, timeZone });
    cache.set(key, format);
  }
  return format;
}

const at = (value: string | number | Date) => (value instanceof Date ? value : new Date(value));

/** `fr` « 12 déc. 2026 », `en` « 12 Dec 2026 », the day in Douala. */
export function formatDate(locale: string, value: string | number | Date): string {
  return dateFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(at(value));
}

/** `fr` « 12 déc. », `en` « 12 Dec »: the day in Douala, without the year. */
export function formatDayMonth(locale: string, value: string | number | Date): string {
  return dateFormat(locale, { day: 'numeric', month: 'short' }).format(at(value));
}

/** « 00:30 » in both languages (24-hour clock), at Douala's time. */
export function formatTime(locale: string, value: string | number | Date): string {
  return dateFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at(value));
}

/** `fr` « 12 déc. 2026, 00:30 », `en` « 12 Dec 2026, 00:30 », at Douala's time. */
export function formatDateTime(locale: string, value: string | number | Date): string {
  return `${formatDate(locale, value)}, ${formatTime(locale, value)}`;
}

/**
 * A calendar day written `YYYY-MM-DD` (a pause's last day, a shop's « depuis »), read as the day it
 * names whatever the zone: `fr` « 26 déc. », `en` « 26 Dec »; with `year`, « 26 déc. 2026 ».
 */
export function formatCalendarDay(locale: string, day: string, options: { year?: boolean } = {}): string {
  const shape: Intl.DateTimeFormatOptions = options.year ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' };
  return dateFormat(locale, shape, 'UTC').format(new Date(`${day}T00:00:00Z`));
}

/** `fr` « novembre 2026 », `en` « November 2026 »: the month of a calendar day `YYYY-MM-DD`. */
export function formatMonthYear(locale: string, day: string): string {
  return dateFormat(locale, { month: 'long', year: 'numeric' }, 'UTC').format(new Date(`${day}T00:00:00Z`));
}

/** The calendar day in Douala, `YYYY-MM-DD` (the key that tells today from yesterday). */
export function doualaDay(value: string | number | Date): string {
  const parts = dateFormat('fr', { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at(value));
  const get = (type: string) => parts.find((part) => part.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/**
 * How long ago (or how far ahead) `value` is from `now`, in the page's language: `fr` « il y a
 * 3 jours », « hier », `en` « 3 days ago », « yesterday ». Days count in Douala's calendar;
 * under a day, hours then minutes.
 */
export function formatRelative(locale: string, value: string | number | Date, now: Date = new Date()): string {
  const format = new Intl.RelativeTimeFormat(tagOf(locale), { numeric: 'auto' });
  const then = at(value);
  const seconds = Math.round((then.getTime() - now.getTime()) / 1000);
  if (Math.abs(seconds) < 60) return format.format(0, 'minute');
  if (Math.abs(seconds) < 3600) return format.format(Math.trunc(seconds / 60), 'minute');
  const days = Math.round((Date.parse(doualaDay(then)) - Date.parse(doualaDay(now))) / 86_400_000);
  if (days === 0) return format.format(Math.trunc(seconds / 3600), 'hour');
  return format.format(days, 'day');
}

/**
 * A time of day given in minutes after midnight (opening hours, pickup slots): `fr` « 9 h »,
 * « 17 h 30 » (as the boards write it, `formatHour`), `en` « 9:00 », « 17:30 »; 1440 is « 24 h » / « 24:00 ».
 */
export function formatClock(locale: string, minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = String(minutes % 60).padStart(2, '0');
  return appLocale(locale) === 'en' ? `${hours}:${rest}` : formatHour(minutes);
}

/** `fr` « 9 h – 19 h », `en` « 9:00 – 19:00 ». */
export function formatClockRange(locale: string, from: number, to: number): string {
  return `${formatClock(locale, from)} – ${formatClock(locale, to)}`;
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
