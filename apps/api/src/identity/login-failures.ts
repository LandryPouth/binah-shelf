import { createHash } from 'node:crypto';

/** Five failed sign-ins a minute per address and email. */
export const LOGIN_FAILURE_LIMIT = 5;
export const LOGIN_FAILURE_WINDOW_MS = 60_000;
const MAX_KEYS = 50_000;

/**
 * Failed sign-ins, counted per client address and email (spec: « per IP and email »).
 * Only failures count, so a reader signing in again and again is never blocked, and
 * junk attempts from elsewhere cannot lock the owner out from their own address.
 * In memory, like the throttler's storage: one API instance.
 */
export class LoginFailures {
  private readonly windows = new Map<string, { count: number; until: number }>();

  constructor(
    private readonly limit = LOGIN_FAILURE_LIMIT,
    private readonly windowMs = LOGIN_FAILURE_WINDOW_MS,
  ) {}

  static key(ip: string, email: string): string {
    return createHash('sha256').update(`${ip}\n${email}`).digest('base64url');
  }

  isBlocked(key: string, now = Date.now()): boolean {
    const window = this.current(key, now);
    return window !== undefined && window.count >= this.limit;
  }

  recordFailure(key: string, now = Date.now()): void {
    const window = this.current(key, now);
    if (window) window.count += 1;
    else {
      if (this.windows.size >= MAX_KEYS) this.prune(now);
      this.windows.set(key, { count: 1, until: now + this.windowMs });
    }
  }

  private current(key: string, now: number) {
    const window = this.windows.get(key);
    if (window && window.until <= now) {
      this.windows.delete(key);
      return undefined;
    }
    return window;
  }

  private prune(now: number): void {
    for (const [key, window] of this.windows)
      if (window.until <= now) this.windows.delete(key);
    // Still full: drop the oldest entries rather than grow without bound.
    for (const key of this.windows.keys()) {
      if (this.windows.size < MAX_KEYS) break;
      this.windows.delete(key);
    }
  }
}
