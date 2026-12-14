/** Five wrong codes in 15 minutes per account, then 15 minutes refused (story 10-07). */
export const SECOND_FACTOR_ATTEMPT_LIMIT = 5;
export const SECOND_FACTOR_WINDOW_MS = 15 * 60_000;
export const SECOND_FACTOR_LOCK_MS = 15 * 60_000;
const MAX_KEYS = 10_000;

export interface SecondFactorAttempt {
  key: string;
  at: number;
}

/**
 * Wrong second-factor codes per account, as `login-failures.ts`: an attempt is counted when it
 * starts (parallel requests cannot all slip past) and forgiven when it succeeds. The attempt
 * reaching the limit locks the account for 15 minutes from then. In memory: one API instance.
 */
export class SecondFactorAttempts {
  private readonly accounts = new Map<string, { failures: number[]; lockedUntil: number }>();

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
    if (account.failures.length >= this.limit) account.lockedUntil = now + this.lockMs;
    return { key, at: now };
  }

  /** The attempt succeeded: it was not a failure. */
  forgive(attempt: SecondFactorAttempt, now = Date.now()): void {
    const account = this.current(attempt.key, now);
    const index = account.failures.lastIndexOf(attempt.at);
    if (index < 0) return;
    account.failures.splice(index, 1);
    if (account.failures.length < this.limit) account.lockedUntil = 0;
  }

  clear(key: string): void {
    this.accounts.delete(key);
  }

  private current(key: string, now: number) {
    let account = this.accounts.get(key);
    if (!account) {
      if (this.accounts.size >= MAX_KEYS) this.prune(now);
      account = { failures: [], lockedUntil: 0 };
      this.accounts.set(key, account);
    }
    account.failures = account.failures.filter((at) => at > now - this.windowMs);
    return account;
  }

  private prune(now: number): void {
    for (const [key, account] of this.accounts)
      if (account.lockedUntil <= now && account.failures.every((at) => at <= now - this.windowMs)) this.accounts.delete(key);
    for (const key of this.accounts.keys()) {
      if (this.accounts.size < MAX_KEYS) break;
      this.accounts.delete(key);
    }
  }
}
