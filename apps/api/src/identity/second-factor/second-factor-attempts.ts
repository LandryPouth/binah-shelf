/** Five wrong codes in 15 minutes per account, then 15 minutes refused (story 10-07). */
export const SECOND_FACTOR_ATTEMPT_LIMIT = 5;
export const SECOND_FACTOR_WINDOW_MS = 15 * 60_000;
export const SECOND_FACTOR_LOCK_MS = 15 * 60_000;
/**
 * The third lock within 24 hours lasts 24 hours (review 1): a stolen password then buys about 20 guesses a
 * day instead of about 480. A right code clears the count: the owner is back.
 */
export const SECOND_FACTOR_LOCKS_BEFORE_LONG_LOCK = 3;
export const SECOND_FACTOR_LONG_LOCK_MS = 24 * 60 * 60_000;
const MAX_KEYS = 10_000;

export interface SecondFactorAttempt {
  key: string;
  at: number;
  /** Set when this attempt locked the account: only that lock is ever taken back (review 3). */
  lock?: { at: number; previousLockedUntil: number };
}

/**
 * Wrong second-factor codes per account, as `login-failures.ts`: an attempt is counted when it
 * starts (parallel requests cannot all slip past) and forgiven when it succeeds. The attempt
 * reaching the limit locks the account for 15 minutes from then, and the third lock within 24 hours
 * for 24 hours. In memory: one API instance, so a restart starts the count again (plan.md, Decisions).
 */
export class SecondFactorAttempts {
  private readonly accounts = new Map<string, { failures: number[]; locks: number[]; lockedUntil: number }>();

  constructor(
    private readonly limit = SECOND_FACTOR_ATTEMPT_LIMIT,
    private readonly windowMs = SECOND_FACTOR_WINDOW_MS,
    private readonly lockMs = SECOND_FACTOR_LOCK_MS,
  ) {}

  /** Counts an attempt starting now; `null` while the account is locked. */
  begin(key: string, now = Date.now()): SecondFactorAttempt | null {
    const account = this.current(key, now);
    if (account.lockedUntil > now) return null;
    account.failures.push(now);
    if (account.failures.length >= this.limit) {
      const previousLockedUntil = account.lockedUntil;
      account.locks.push(now);
      const long = account.locks.length >= SECOND_FACTOR_LOCKS_BEFORE_LONG_LOCK;
      account.lockedUntil = now + (long ? SECOND_FACTOR_LONG_LOCK_MS : this.lockMs);
      return { key, at: now, lock: { at: now, previousLockedUntil } };
    }
    return { key, at: now };
  }

  /**
   * The attempt ended without a wrong code (another error: no factor, already enrolled, a lost
   * session): it was not a failure, and a lock it set is taken back. Earlier locks stay (review 2:
   * an error reachable on demand must never reset the count toward the 24-hour lock), and so does a
   * lock another attempt set while this one ran (review 3: a 409 raced with a wrong code).
   */
  forgive(attempt: SecondFactorAttempt, now = Date.now()): void {
    const account = this.current(attempt.key, now);
    const index = account.failures.lastIndexOf(attempt.at);
    if (index < 0) return;
    account.failures.splice(index, 1);
    if (!attempt.lock || account.failures.length >= this.limit) return;
    const lock = account.locks.lastIndexOf(attempt.lock.at);
    if (lock < 0) return;
    account.locks.splice(lock, 1);
    account.lockedUntil = attempt.lock.previousLockedUntil;
  }

  /** The right code: not a failure, and the owner is back, so the earlier locks no longer count. */
  succeed(attempt: SecondFactorAttempt, now = Date.now()): void {
    this.forgive(attempt, now);
    this.current(attempt.key, now).locks = [];
  }

  /** How long `key` stays locked from `now`, in ms (0 when it is not): the 429 says the real wait. */
  lockedFor(key: string, now = Date.now()): number {
    const account = this.accounts.get(key);
    return account ? Math.max(0, account.lockedUntil - now) : 0;
  }

  clear(key: string): void {
    this.accounts.delete(key);
  }

  private current(key: string, now: number) {
    let account = this.accounts.get(key);
    if (!account) {
      if (this.accounts.size >= MAX_KEYS) this.prune(now);
      account = { failures: [], locks: [], lockedUntil: 0 };
      this.accounts.set(key, account);
    }
    account.failures = account.failures.filter((at) => at > now - this.windowMs);
    account.locks = account.locks.filter((at) => at > now - SECOND_FACTOR_LONG_LOCK_MS);
    return account;
  }

  private prune(now: number): void {
    for (const [key, account] of this.accounts)
      if (
        account.lockedUntil <= now &&
        account.failures.every((at) => at <= now - this.windowMs) &&
        account.locks.every((at) => at <= now - SECOND_FACTOR_LONG_LOCK_MS)
      )
        this.accounts.delete(key);
    for (const key of this.accounts.keys()) {
      if (this.accounts.size < MAX_KEYS) break;
      this.accounts.delete(key);
    }
  }
}
