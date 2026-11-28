import { LoginFailures } from './login-failures.js';

describe('LoginFailures', () => {
  const key = LoginFailures.key('41.202.1.7', 'aicha@example.com');

  it('blocks after five failures, for the rest of the minute only', () => {
    const failures = new LoginFailures();
    for (let i = 0; i < 5; i++) {
      expect(failures.isBlocked(key, 1_000)).toBe(false);
      failures.recordFailure(key, 1_000);
    }
    expect(failures.isBlocked(key, 1_000)).toBe(true);
    expect(failures.isBlocked(key, 61_001)).toBe(false);
  });

  it('counts per address and email: the same email from elsewhere is not blocked', () => {
    const failures = new LoginFailures();
    for (let i = 0; i < 5; i++) failures.recordFailure(key, 0);
    expect(failures.isBlocked(LoginFailures.key('41.202.9.9', 'aicha@example.com'), 0)).toBe(false);
    expect(failures.isBlocked(LoginFailures.key('41.202.1.7', 'paul@example.com'), 0)).toBe(false);
  });
});
