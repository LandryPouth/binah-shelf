export interface FailureLimiterOptions {
  /** Failures an address may cause in a window before it is answered 429. */
  limit: number;
  windowMs: number;
  /** Addresses remembered at most; the oldest is forgotten first. */
  maxAddresses?: number;
}

/**
 * Counts the webhook's refused requests (bad signature, bad handshake) per client address, in
 * this process: past the limit, that address gets 429 for the rest of the window. A request
 * signed with the app secret is never counted nor refused (Meta's own traffic is not throttled).
 * Memory is bounded (`maxAddresses`, oldest first).
 */
export class FailureLimiter {
  private readonly windows = new Map<string, { count: number; resetAt: number }>();
  private readonly maxAddresses: number;

  constructor(private readonly options: FailureLimiterOptions) {
    this.maxAddresses = options.maxAddresses ?? 10_000;
  }

  get size(): number {
    return this.windows.size;
  }

  blocked(address: string, now = Date.now()): boolean {
    const window = this.windows.get(address);
    return Boolean(window && window.resetAt > now && window.count >= this.options.limit);
  }

  /** Records one failure; returns the address's count in its current window. */
  record(address: string, now = Date.now()): number {
    let window = this.windows.get(address);
    if (!window || window.resetAt <= now) {
      this.windows.delete(address);
      if (this.windows.size >= this.maxAddresses) this.windows.delete(this.windows.keys().next().value!);
      window = { count: 0, resetAt: now + this.options.windowMs };
      this.windows.set(address, window);
    }
    window.count++;
    return window.count;
  }

  /** The log is sampled: the first failure of a window, and the one that reaches the limit. */
  worthLogging(count: number): boolean {
    return count === 1 || count === this.options.limit;
  }
}
