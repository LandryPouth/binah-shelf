import { LoginFailures } from './login-failures.js';

describe('LoginFailures', () => {
  const key = LoginFailures.key('41.202.1.7', 'aicha@example.com');

  it('lets five attempts through, then blocks for the rest of the minute only', () => {
    const failures = new LoginFailures();
    for (let i = 0; i < 5; i++) expect(failures.begin(key, 1_000)).toBe(true);
    expect(failures.begin(key, 1_000)).toBe(false);
    expect(failures.begin(key, 61_001)).toBe(true);
  });

  it('counts an attempt when it starts: parallel attempts cannot all slip through', () => {
    const failures = new LoginFailures();
    const started = Array.from({ length: 30 }, () => failures.begin(key, 0));
    expect(started.filter(Boolean)).toHaveLength(5);
  });

  it('a successful attempt is forgiven, so signing in again and again never blocks', () => {
    const failures = new LoginFailures();
    for (let i = 0; i < 10; i++) {
      expect(failures.begin(key, 0)).toBe(true);
      failures.forgive(key, 0);
    }
  });

  it('counts per address and email: the same email from elsewhere is not blocked', () => {
    const failures = new LoginFailures();
    for (let i = 0; i < 5; i++) failures.begin(key, 0);
    expect(failures.begin(LoginFailures.key('41.202.9.9', 'aicha@example.com'), 0)).toBe(true);
    expect(failures.begin(LoginFailures.key('41.202.1.7', 'paul@example.com'), 0)).toBe(true);
  });
});
