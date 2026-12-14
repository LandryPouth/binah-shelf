/**
 * Open Library requests one account may spend a minute (story 15-07 review, rounds 1 and 2): 10 of
 * the process's 15, counted as the requests really sent — the `/isbn` redirect, the edition, each
 * author, and the covers of 15-01 — so one account never spends the whole budget whatever route it
 * calls, and a seller still gets 2 to 3 lookups a minute (a lookup is 3 to 5 requests).
 */
export const OPEN_LIBRARY_REQUESTS_PER_ACCOUNT_MINUTE = 10;
const WINDOW_MS = 60_000;

/** What an account may still spend at the source: one unit per request sent. */
export type Allowance = { take(now?: number): boolean };

/**
 * Each account's share of the process's Open Library budget (story 15-07 review, P1): a sliding
 * minute of the requests its lookups made, facts and covers alike. In memory, per process, as the
 * budget itself; an account idle for a minute is forgotten.
 */
export class AccountAllowances {
  private readonly taken = new Map<string, number[]>();

  constructor(private readonly perMinute = OPEN_LIBRARY_REQUESTS_PER_ACCOUNT_MINUTE) {}

  for(accountId: string): Allowance {
    return { take: (now = Date.now()) => this.take(accountId, now) };
  }

  private take(accountId: string, now: number): boolean {
    this.forget(now);
    const times = this.taken.get(accountId) ?? [];
    if (times.length >= this.perMinute) return false;
    times.push(now);
    this.taken.set(accountId, times);
    return true;
  }

  private forget(now: number): void {
    for (const [account, times] of this.taken) {
      while (times.length > 0 && times[0]! <= now - WINDOW_MS) times.shift();
      if (times.length === 0) this.taken.delete(account);
    }
  }
}

/** The process's shares, one for the facts (15-07) and the covers (15-01) routes, as `OPEN_LIBRARY_BUDGET` is one budget. */
export const OPEN_LIBRARY_ACCOUNT_SHARES = new AccountAllowances();
