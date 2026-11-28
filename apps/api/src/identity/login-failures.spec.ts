import { LoginFailures } from './login-failures.js';

describe('LoginFailures', () => {
  const key = LoginFailures.key('41.202.1.7', 'aicha@example.com');

  it('lets five attempts through, then blocks for the rest of the minute only', () => {
    const failures = new LoginFailures();
    for (let i = 0; i < 5; i++) expect(failures.begin(key, 1_000)).not.toBeNull();
    expect(failures.begin(key, 1_000)).toBeNull();
    expect(failures.begin(key, 61_001)).not.toBeNull();
  });

  it('counts an attempt when it starts: parallel attempts cannot all slip through', () => {
    const failures = new LoginFailures();
    const started = Array.from({ length: 30 }, () => failures.begin(key, 0));
    expect(started.filter((a) => a !== null)).toHaveLength(5);
  });

  it('a successful attempt is forgiven, so signing in again and again never blocks', () => {
    const failures = new LoginFailures();
    for (let i = 0; i < 10; i++) {
      const attempt = failures.begin(key, 0);
      expect(attempt).not.toBeNull();
      failures.forgive(attempt!, 0);
    }
  });

  it('counts per address and email: the same email from elsewhere is not blocked', () => {
    const failures = new LoginFailures();
    for (let i = 0; i < 5; i++) failures.begin(key, 0);
    expect(failures.begin(LoginFailures.key('41.202.9.9', 'aicha@example.com'), 0)).not.toBeNull();
    expect(failures.begin(LoginFailures.key('41.202.1.7', 'paul@example.com'), 0)).not.toBeNull();
  });

  it('a success forgives only in the window it was counted in', () => {
    const failures = new LoginFailures();
    failures.begin(key, 0); // opens a window that ends at 60 000
    const late = failures.begin(key, 59_999)!; // counted at the end of that window
    for (let i = 0; i < 5; i++) failures.begin(key, 60_001); // the next window fills up
    failures.forgive(late, 60_002);
    expect(failures.begin(key, 60_003)).toBeNull();
  });
});
