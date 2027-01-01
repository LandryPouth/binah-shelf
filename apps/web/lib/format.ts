import {
  copyTitle,
  doualaDay,
  formatCalendarDay,
  formatClock,
  formatClockAt,
  formatClockRange,
  formatDate,
  formatDateTime,
  formatDayMonth,
  formatMonthYear,
  formatPrice,
  formatPriceRange,
  formatTime,
  formatWeekdayDate,
  formatWeekdayInSentence,
  languageName,
  priceDigits,
} from "@binah/shared";
import { useLocale } from "next-intl";

/** What a screen shows for a date it cannot read: a dash, never « Invalid Date » nor a crashed page. */
export const NO_DATE = "—";

/** A phone number, masked or whole, that never breaks across two lines. */
export const unbroken = (text: string) => text.replace(/ /g, "\u00a0");

/**
 * A date written for a screen: the shared module throws `RangeError` on a value that is not a date
 * (a caller's bug, caught by its tests), and a screen shows `NO_DATE` instead of taking its whole
 * segment down through the error boundary (story 12-03, review 2 P2-2). Other errors still throw.
 */
function shown(write: () => string): string {
  try {
    return write();
  } catch (error) {
    if (error instanceof RangeError) return NO_DATE;
    throw error;
  }
}

/** Douala's calendar day `YYYY-MM-DD` of `at`, or null when `at` is not a date (a screen's key, never thrown). */
export function doualaDayOrNull(at: string | number | Date): string | null {
  try {
    return doualaDay(at);
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

/**
 * The shared format module (`@binah/shared`, story 12-03) bound to one locale: prices, numbers,
 * dates and times as the page's language writes them, at Douala's time. A component reads it with
 * `useFormat()` (client, or a server component that is not async), an async server component with
 * `await getFormat()` (`lib/format-server.ts`); the web never calls `Intl` or `toLocale*` for display itself.
 */
export function formatFor(locale: string) {
  return {
    locale,
    price: (xaf: number) => formatPrice(locale, xaf),
    /** « 3 800 – 7 500 F » / « 3,800 – 7,500 FCFA », one price when the bounds are equal (story 16-01). */
    priceRange: (minXaf: number, maxXaf: number) => formatPriceRange(locale, minXaf, maxXaf),
    priceDigits: (xaf: number) => priceDigits(locale, xaf),
    date: (at: string | number | Date) => shown(() => formatDate(locale, at)),
    dayMonth: (at: string | number | Date) => shown(() => formatDayMonth(locale, at)),
    time: (at: string | number | Date) => shown(() => formatTime(locale, at)),
    dateTime: (at: string | number | Date) => shown(() => formatDateTime(locale, at)),
    calendarDay: (day: string, options?: { year?: boolean }) => shown(() => formatCalendarDay(locale, day, options)),
    monthYear: (day: string) => shown(() => formatMonthYear(locale, day)),
    clock: (minutes: number) => formatClock(locale, minutes),
    /** The time `at` reads in Douala, minutes always written: `fr` « 11 h 05 », `en` « 11:05 ». */
    clockAt: (at: string | number | Date) => shown(() => formatClockAt(locale, at)),
    weekdayDate: (at: string | number | Date) => shown(() => formatWeekdayDate(locale, at)),
    /** `fr` « vendredi 27 novembre »: the weekday and day inside a sentence (story 18-04's « avant le … »). */
    weekdayInSentence: (at: string | number | Date) => shown(() => formatWeekdayInSentence(locale, at)),
    clockRange: (from: number, to: number) => formatClockRange(locale, from, to),
    languageName: (code: string) => languageName(locale, code),
    /** A chosen copy named in a list, a button or a message (story 15-15): « Deep Work (anglais) », the language only when not the page's. */
    copyTitle: (title: string, language: string | null | undefined, quantity?: number) => copyTitle(locale, title, language, quantity),
  };
}

export type Format = ReturnType<typeof formatFor>;

/** « novembre 2026 » / « November 2026 »: the month of Douala's day for `at`, or `NO_DATE` when it is not a date. */
export function memberSinceOf(format: Format, at: string | number | Date): string {
  const day = doualaDayOrNull(at);
  return day === null ? NO_DATE : format.monthYear(day);
}

/** The page's formats, in a client component or a server component that is not async. */
const byLocale = new Map<string, Format>();

/** The page's formatter: one object per locale, stable across renders (safe in a hook's dependencies). */
export function useFormat(): Format {
  const locale = useLocale();
  let format = byLocale.get(locale);
  if (!format) {
    format = formatFor(locale);
    byLocale.set(locale, format);
  }
  return format;
}
