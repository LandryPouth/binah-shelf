/*
 * How long a checkout holds copies (story 05-02): `STOCK_HOLD_MINUTES`, 15 by default. A value that
 * is not a whole number of minutes from 1 to 60 is refused when the API starts, never read as 15
 * silently: a typo must not hold the last copy for hours.
 */
export const STOCK_HOLD_MINUTES_DEFAULT = 15;
const STOCK_HOLD_MINUTES_MAX = 60;

/** The hold's length in minutes, from `env` (`STOCK_HOLD_MINUTES`). Throws on a bad value. */
export function stockHoldMinutes(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.STOCK_HOLD_MINUTES?.trim();
  if (!raw) return STOCK_HOLD_MINUTES_DEFAULT;
  const minutes = Number(raw);
  if (!/^\d+$/.test(raw) || minutes < 1 || minutes > STOCK_HOLD_MINUTES_MAX)
    throw new Error(`STOCK_HOLD_MINUTES must be a whole number of minutes from 1 to ${STOCK_HOLD_MINUTES_MAX}`);
  return minutes;
}

/** When a hold made at `now` ends: `minutes` later, to the millisecond. */
export const holdExpiry = (now: Date, minutes: number): Date => new Date(now.getTime() + minutes * 60_000);
