/** Open Library requests one account may spend a minute (story 15-07 review, P1): 6 of the process's 15, about two lookups. */
export const FACTS_UNITS_PER_ACCOUNT_MINUTE = 6;
const WINDOW_MS = 60_000;

/** What a lookup may still spend for its account: one unit per request to the source. */
export type Allowance = { take(now?: number): boolean };

/**
 * Each account's share of the process's Open Library budget (story 15-07 review, P1): a sliding
 * minute of the requests its lookups made, so one account (whatever route it calls) cannot spend
 * the shared budget and leave every other seller with « Recherche impossible ». In memory, per
 * process, as the budget itself; an account idle for a minute is forgotten.
 */
export class AccountAllowances {
  private readonly taken = new Map<string, number[]>();

  constructor(private readonly perMinute = FACTS_UNITS_PER_ACCOUNT_MINUTE) {}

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
