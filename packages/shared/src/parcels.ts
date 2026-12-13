import { formatWeekdayInSentence } from './format.ts';

/**
 * « Vos colis » (story 07-06): how long a shop has left to accept a paid order, and today's date
 * in Douala for the page's eyebrow. The API copies `acceptBy` at payment; nothing happens past it
 * until refunds exist (decided by the owner on 07/12/2026): the countdown only says « en retard ».
 */
export const DOUALA_TIME_ZONE = 'Africa/Douala';

/** Under this many minutes left, the due text is drawn in the accent (« réponse sous 2 h »). */
export const PARCEL_URGENT_MINUTES = 120;

export type AcceptCountdown = { overdue: boolean; hours: number; minutes: number; urgent: boolean };

/**
 * The time left before `acceptBy`, at `now`, rounded up to the minute (« Il reste 1 h 40 »); past
 * it, `overdue` with how late, rounded down.
 */
export function acceptCountdown(acceptBy: Date | string, now: Date = new Date()): AcceptCountdown {
  const left = new Date(acceptBy).getTime() - now.getTime();
  const overdue = left <= 0;
  const total = overdue ? Math.floor(Math.abs(left) / 60_000) : Math.ceil(left / 60_000);
  return { overdue, hours: Math.floor(total / 60), minutes: total % 60, urgent: !overdue && total < PARCEL_URGENT_MINUTES };
}

/**
 * « vendredi 27 novembre »: the day in Douala, in the page's language (`fr`, `en`), written inside a
 * sentence. Not `doualaDay` (`format.ts`, the `YYYY-MM-DD` key): renamed when 12-03 met 07-05; the
 * locale tag is the format module's, never the caller's (story 12-07).
 */
export function doualaWeekday(now: Date, locale: string): string {
  return formatWeekdayInSentence(locale, now);
}
