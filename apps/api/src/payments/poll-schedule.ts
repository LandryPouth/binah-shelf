/**
 * When an open operation is read next (gap G1: no webhook): every 5 s for its first 2 minutes,
 * every 30 s up to 15 minutes, every 5 minutes up to 24 hours; past 24 hours, null (the operation
 * goes to the owner's review, 08-09). Counted from the operation's creation. While the order's books
 * are held (`heldUntil`), never later than 10 s before the hold ends, then every 5 s until it does:
 * a payment confirmed at the last moment must still pay the order.
 */
export const POLL_EVERY_5_S_UNTIL_MS = 2 * 60_000;
export const POLL_EVERY_30_S_UNTIL_MS = 15 * 60_000;
export const POLL_GIVE_UP_AFTER_MS = 24 * 3_600_000;
export const LAST_READS_BEFORE_HOLD_END_MS = 10_000;

export function nextPollAt(createdAt: Date, now: Date, heldUntil: Date | null = null): Date | null {
  const age = now.getTime() - createdAt.getTime();
  if (age >= POLL_GIVE_UP_AFTER_MS) return null;
  const step = age < POLL_EVERY_5_S_UNTIL_MS ? 5_000 : age < POLL_EVERY_30_S_UNTIL_MS ? 30_000 : 5 * 60_000;
  const next = now.getTime() + step;
  if (!heldUntil || heldUntil <= now) return new Date(next);
  const lastReads = heldUntil.getTime() - LAST_READS_BEFORE_HOLD_END_MS;
  return new Date(Math.min(next, now.getTime() < lastReads ? lastReads : now.getTime() + 5_000));
}

/**
 * The next read after one that could not be written: 5 s later while the books may still be held (its
 * first 15 minutes: the answer may be « paid »), then as usual; null past 24 hours (its claim holds).
 */
export function nextPollAfterFailure(createdAt: Date, now: Date): Date | null {
  return now.getTime() - createdAt.getTime() < POLL_EVERY_30_S_UNTIL_MS ? new Date(now.getTime() + 5_000) : nextPollAt(createdAt, now);
}

/** A `SENDING` operation older than this was never answered (a crash between the commit and the call): `UNKNOWN`. */
export const SENDING_STALE_AFTER_MS = 2 * 60_000;
