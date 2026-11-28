import { createHash } from 'node:crypto';

/** Five failed sign-ins a minute per address and email. */
export const LOGIN_FAILURE_LIMIT = 5;
export const LOGIN_FAILURE_WINDOW_MS = 60_000;
const MAX_KEYS = 50_000;

/**
 * Failed sign-ins, counted per client address and email (spec: « per IP and email »).
 * Only failures count, so a reader signing in again and again is never blocked, and
 * junk attempts from elsewhere cannot lock the owner out from their own address.
 * An attempt is counted when it starts, before the slow password check, and forgiven
 * when it succeeds: parallel requests cannot all slip past the limit.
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

  /**
   * Counts an attempt starting now. Returns the attempt (to `forgive` it), or null
   * when the limit is already reached.
   */
  begin(key: string, now = Date.now()): { key: string; until: number } | null {
    let window = this.current(key, now);
    if (window && window.count >= this.limit) return null;
    if (window) window.count += 1;
    else {
      if (this.windows.size >= MAX_KEYS) this.prune(now);
      window = { count: 1, until: now + this.windowMs };
      this.windows.set(key, window);
    }
    return { key, until: window.until };
  }

  /** The attempt succeeded: it was not a failure after all, in the window it was counted in. */
  forgive(attempt: { key: string; until: number }, now = Date.now()): void {
    const window = this.current(attempt.key, now);
    if (window && window.until === attempt.until && window.count > 0) window.count -= 1;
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
