import {
  formatCalendarDay,
  formatClock,
  formatClockAt,
  formatClockRange,
  formatDate,
  formatDateTime,
  formatDayMonth,
  formatMonthYear,
  formatPrice,
  formatTime,
  formatWeekdayDate,
  languageName,
  priceDigits,
} from "@binah/shared";
import { useLocale } from "next-intl";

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
    priceDigits: (xaf: number) => priceDigits(locale, xaf),
    date: (at: string | number | Date) => formatDate(locale, at),
    dayMonth: (at: string | number | Date) => formatDayMonth(locale, at),
    time: (at: string | number | Date) => formatTime(locale, at),
    dateTime: (at: string | number | Date) => formatDateTime(locale, at),
    calendarDay: (day: string, options?: { year?: boolean }) => formatCalendarDay(locale, day, options),
    monthYear: (day: string) => formatMonthYear(locale, day),
    clock: (minutes: number) => formatClock(locale, minutes),
    /** The time `at` reads in Douala, minutes always written: `fr` « 11 h 05 », `en` « 11:05 ». */
    clockAt: (at: string | number | Date) => formatClockAt(locale, at),
    weekdayDate: (at: string | number | Date) => formatWeekdayDate(locale, at),
    clockRange: (from: number, to: number) => formatClockRange(locale, from, to),
    languageName: (code: string) => languageName(locale, code),
  };
}

export type Format = ReturnType<typeof formatFor>;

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
