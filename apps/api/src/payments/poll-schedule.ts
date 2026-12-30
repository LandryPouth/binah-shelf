/**
 * When an open operation is read next (gap G1: no webhook): every 5 s for its first 2 minutes,
 * every 30 s up to 15 minutes, every 5 minutes up to 24 hours; past 24 hours, null (the operation
 * goes to the owner's review, 08-09). Counted from the operation's creation.
 */
export const POLL_EVERY_5_S_UNTIL_MS = 2 * 60_000;
export const POLL_EVERY_30_S_UNTIL_MS = 15 * 60_000;
export const POLL_GIVE_UP_AFTER_MS = 24 * 3_600_000;

export function nextPollAt(createdAt: Date, now: Date): Date | null {
  const age = now.getTime() - createdAt.getTime();
  if (age >= POLL_GIVE_UP_AFTER_MS) return null;
  const step = age < POLL_EVERY_5_S_UNTIL_MS ? 5_000 : age < POLL_EVERY_30_S_UNTIL_MS ? 30_000 : 5 * 60_000;
  return new Date(now.getTime() + step);
}

/** A `SENDING` operation older than this was never answered (a crash between the commit and the call): `UNKNOWN`. */
export const SENDING_STALE_AFTER_MS = 2 * 60_000;
