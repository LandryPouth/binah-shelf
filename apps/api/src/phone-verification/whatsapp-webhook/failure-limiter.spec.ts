import { FailureLimiter } from './failure-limiter.js';

describe('FailureLimiter (forged webhook requests, per address)', () => {
  const start = 1_000_000;

  it('blocks an address once it reached the limit within the window, then forgets it', () => {
    const limiter = new FailureLimiter({ limit: 3, windowMs: 60_000 });
    expect(limiter.blocked('192.0.2.1', start)).toBe(false);
    expect([1, 2, 3].map((i) => limiter.record('192.0.2.1', start + i))).toEqual([1, 2, 3]);
    expect(limiter.blocked('192.0.2.1', start + 10)).toBe(true);
    // Another address is not affected.
    expect(limiter.blocked('192.0.2.2', start + 10)).toBe(false);
    // A new window starts clean.
    expect(limiter.blocked('192.0.2.1', start + 60_001)).toBe(false);
    expect(limiter.record('192.0.2.1', start + 60_002)).toBe(1);
  });

  it('keeps a bounded number of addresses (a spray of addresses cannot grow memory)', () => {
    const limiter = new FailureLimiter({ limit: 3, windowMs: 60_000, maxAddresses: 2 });
    limiter.record('a', start);
    limiter.record('b', start);
    limiter.record('c', start);
    expect(limiter.size).toBe(2);
  });

  it('logs only the first failure of a window and the one that reaches the limit', () => {
    const limiter = new FailureLimiter({ limit: 3, windowMs: 60_000 });
    const logged = [1, 2, 3, 4].map((i) => limiter.worthLogging(limiter.record('x', start + i)));
    expect(logged).toEqual([true, false, true, false]);
  });
});
