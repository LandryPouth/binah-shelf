/*
 * When an acceptance deadline is judged (story 18-01): a deadline that ends while a shop sleeps,
 * between 20:00 and 10:00 in Douala, is judged at the next 10:00. Pure.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** Douala is UTC+1 all year. */
const DOUALA_OFFSET = HOUR;
/** The first and the first hour after the day, in Douala. */
const DAY_STARTS = 10;
const DAY_ENDS = 20;

export function judgedAt(acceptBy: Date): Date {
  const local = acceptBy.getTime() + DOUALA_OFFSET;
  const midnight = local - (((local % DAY) + DAY) % DAY);
  const hour = Math.floor((local - midnight) / HOUR);
  if (hour >= DAY_STARTS && hour < DAY_ENDS) return acceptBy;
  const morning = midnight + (hour >= DAY_ENDS ? DAY : 0) + DAY_STARTS * HOUR;
  return new Date(morning - DOUALA_OFFSET);
}

/** A line of a shop's journal: `SHOP_SUSPENDED` or `SHOP_REINSTATED`, oldest first. */
export type SuspensionLine = { action: string; createdAt: Date };

/** Whether the shop whose lines these are was suspended at any time between `from` and `to`. */
export function suspendedDuring(lines: readonly SuspensionLine[], from: Date, to: Date): boolean {
  let since: Date | null = null;
  for (const line of lines) {
    if (line.action === 'SHOP_SUSPENDED') since ??= line.createdAt;
    else if (since) {
      if (since <= to && line.createdAt >= from) return true;
      since = null;
    }
  }
  // Still suspended.
  return since !== null && since <= to;
}
