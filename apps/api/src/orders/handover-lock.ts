/**
 * The guard on one handover code (stories 09-01 and 09-03), as pure rules: the order's service
 * reads the wrong codes of the window and the order's lock count under the order's row lock, then
 * asks these. A code is one generation of `HMAC(secret, id:generation)`; a renewal starts a new
 * generation, with no wrong code and no lock.
 *
 * - 5 wrong codes within 15 minutes lock the handover until the oldest leaves the window (09-01).
 * - The 3rd lock of one generation blocks the code until the reader renews it (09-03).
 * - So does the 15th wrong code of one generation, whatever its timing (09-03, review 1 P1): a shop
 *   that keeps 4 wrong codes in each window never makes a lock, so the locks alone do not bound the
 *   guessing. 15 wrong codes at most per generation, 60 per order over its 4 generations
 *   (1 + 3 renewals), out of 10 000.
 */
export const HANDOVER_WRONG_MAX = 5;
export const HANDOVER_WINDOW_MS = 15 * 60_000;
/** Locks of one generation before the code is blocked (423 `HANDOVER_CODE_BLOCKED`). */
export const HANDOVER_LOCKS_MAX = 3;
/** Wrong codes of one generation, at any pace, before the code is blocked: the true bound. */
export const HANDOVER_WRONG_PER_CODE_MAX = HANDOVER_WRONG_MAX * HANDOVER_LOCKS_MAX;
/** New codes a reader may ask for one order (409 `HANDOVER_CODE_RENEW_LIMIT` past it). */
export const HANDOVER_RENEWALS_MAX = 3;

export type HandoverGate = { state: 'open'; triesLeft: number } | { state: 'locked'; until: Date } | { state: 'blocked' };

export type WrongCodeOutcome =
  | { refusal: 'wrong'; triesLeft: number; locks: number }
  | { refusal: 'locked'; until: Date; locks: number }
  | { refusal: 'blocked'; locks: number };

const unlockAt = (oldest: Date) => new Date(oldest.getTime() + HANDOVER_WINDOW_MS);

/**
 * Whether a code may be tried now. `locks`: this generation's locks so far; `wrongInWindow`: its
 * wrong codes of the last 15 minutes, oldest first; `wrongTotal`: all its wrong codes, at any time.
 */
export function handoverGate(locks: number, wrongInWindow: readonly Date[], wrongTotal: number): HandoverGate {
  if (locks >= HANDOVER_LOCKS_MAX || wrongTotal >= HANDOVER_WRONG_PER_CODE_MAX) return { state: 'blocked' };
  if (wrongInWindow.length >= HANDOVER_WRONG_MAX) return { state: 'locked', until: unlockAt(wrongInWindow[0]!) };
  // The tries the shop reads count down to whichever comes first: the window's lock or the code's
  // cap of 15 (review 2, P3).
  return { state: 'open', triesLeft: Math.min(HANDOVER_WRONG_MAX - wrongInWindow.length, HANDOVER_WRONG_PER_CODE_MAX - wrongTotal) };
}

/**
 * The answer to a wrong code tried through an open gate, and the generation's lock count after it:
 * the 5th wrong code of the window adds a lock, and the 3rd lock blocks the code at once. The 15th
 * wrong code of the generation blocks it too, and sets the count to 3 so every page reads it blocked.
 * `wrongTotalBefore`: the generation's wrong codes before this one, at any time.
 */
export function afterWrongCode(locks: number, wrongBefore: readonly Date[], wrongTotalBefore: number, now: Date): WrongCodeOutcome {
  if (wrongTotalBefore + 1 >= HANDOVER_WRONG_PER_CODE_MAX) return { refusal: 'blocked', locks: Math.max(locks, HANDOVER_LOCKS_MAX) };
  const left = HANDOVER_WRONG_MAX - wrongBefore.length - 1;
  if (left > 0) return { refusal: 'wrong', triesLeft: Math.min(left, HANDOVER_WRONG_PER_CODE_MAX - wrongTotalBefore - 1), locks };
  const more = locks + 1;
  if (more >= HANDOVER_LOCKS_MAX) return { refusal: 'blocked', locks: more };
  return { refusal: 'locked', until: unlockAt(wrongBefore[0] ?? now), locks: more };
}
