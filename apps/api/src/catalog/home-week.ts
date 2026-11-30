/** Africa/Douala keeps West Africa Time all year: UTC+1, no daylight saving. */
const DOUALA_OFFSET_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** At least this many copies this week, or the rail falls back to the latest ones. */
export const WEEK_MIN_ARRIVALS = 4;
/** The most copies the rail shows, and the most books on the hero shelf. */
export const ARRIVALS_MAX = 12;
export const SHELF_MAX = 6;
export const HOME_STORES_MAX = 6;

/**
 * Where « this week » starts: midnight in Douala six days before today, so the week is the
 * last 7 calendar days there, today included. Computed by the API, so the web never
 * guesses a time zone.
 */
export function weekStart(now: Date): Date {
  const local = now.getTime() + DOUALA_OFFSET_MS;
  const localMidnight = local - (((local % DAY_MS) + DAY_MS) % DAY_MS);
  return new Date(localMidnight - 6 * DAY_MS - DOUALA_OFFSET_MS);
}
