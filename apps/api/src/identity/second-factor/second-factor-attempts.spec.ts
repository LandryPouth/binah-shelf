import { SECOND_FACTOR_ATTEMPT_LIMIT, SECOND_FACTOR_LOCK_MS, SECOND_FACTOR_LONG_LOCK_MS, SecondFactorAttempts } from './second-factor-attempts.js';

const MIN = 60_000;

describe('SecondFactorAttempts: 5 wrong codes in 15 minutes per account, then 15 minutes refused (story 10-07)', () => {
  it('is 5 wrong codes and 15 minutes', () => {
    expect(SECOND_FACTOR_ATTEMPT_LIMIT).toBe(5);
    expect(SECOND_FACTOR_LOCK_MS).toBe(15 * MIN);
  });

  it('the 6th attempt after 5 failures is refused, for 15 minutes from the 5th failure', () => {
    const attempts = new SecondFactorAttempts();
    for (let i = 0; i < 5; i++) expect(attempts.begin('u1', i * MIN)).not.toBeNull();
    expect(attempts.begin('u1', 5 * MIN)).toBeNull();
    expect(attempts.begin('u1', 4 * MIN + 15 * MIN - 1)).toBeNull();
    expect(attempts.begin('u1', 4 * MIN + 15 * MIN)).not.toBeNull();
  });

  it('a success is forgiven: never counted as a failure', () => {
    const attempts = new SecondFactorAttempts();
    for (let i = 0; i < 10; i++) attempts.forgive(attempts.begin('u1', i)!, i);
    expect(attempts.begin('u1', 11)).not.toBeNull();
  });

  it('failures older than 15 minutes no longer count', () => {
    const attempts = new SecondFactorAttempts();
    for (let i = 0; i < 4; i++) attempts.begin('u1', 0);
    expect(attempts.begin('u1', 15 * MIN)).not.toBeNull();
    for (let i = 0; i < 3; i++) expect(attempts.begin('u1', 15 * MIN)).not.toBeNull();
  });

  it('counts per account: another account is never locked by these failures', () => {
    const attempts = new SecondFactorAttempts();
    for (let i = 0; i < 5; i++) attempts.begin('u1', 0);
    expect(attempts.begin('u1', 1)).toBeNull();
    expect(attempts.begin('u2', 1)).not.toBeNull();
  });

  it('clear(account) lifts the lock (the reset script)', () => {
    const attempts = new SecondFactorAttempts();
    for (let i = 0; i < 5; i++) attempts.begin('u1', 0);
    attempts.clear('u1');
    expect(attempts.begin('u1', 1)).not.toBeNull();
  });

  /** Five wrong codes from `at`: a lock, which lasts until `at + 15 min` (or 24 h for the third). */
  const lockAt = (attempts: SecondFactorAttempts, at: number) => {
    for (let i = 0; i < 5; i++) expect(attempts.begin('u1', at)).not.toBeNull();
  };

  it('the third lock within 24 hours lasts 24 hours (review 1)', () => {
    expect(SECOND_FACTOR_LONG_LOCK_MS).toBe(24 * 60 * MIN);
    const attempts = new SecondFactorAttempts();
    lockAt(attempts, 0);
    lockAt(attempts, 15 * MIN);
    // The second lock is still 15 minutes.
    expect(attempts.begin('u1', 30 * MIN - 1)).toBeNull();
    lockAt(attempts, 30 * MIN);
    expect(attempts.begin('u1', 45 * MIN)).toBeNull();
    expect(attempts.begin('u1', 30 * MIN + 24 * 60 * MIN - 1)).toBeNull();
    expect(attempts.begin('u1', 30 * MIN + 24 * 60 * MIN)).not.toBeNull();
  });

  it('locks older than 24 hours do not count toward the long lock', () => {
    const attempts = new SecondFactorAttempts();
    lockAt(attempts, 0);
    lockAt(attempts, 15 * MIN);
    lockAt(attempts, 24 * 60 * MIN + 1);
    // Only two locks within the last 24 hours: 15 minutes.
    expect(attempts.begin('u1', 24 * 60 * MIN + 15 * MIN + 1)).not.toBeNull();
  });

  it('a right code clears the count of locks: the owner is back', () => {
    const attempts = new SecondFactorAttempts();
    lockAt(attempts, 0);
    lockAt(attempts, 15 * MIN);
    attempts.succeed(attempts.begin('u1', 30 * MIN)!, 30 * MIN);
    for (let i = 0; i < 4; i++) attempts.begin('u1', 31 * MIN);
    // The 5th wrong code locks again, for 15 minutes only.
    attempts.begin('u1', 31 * MIN);
    expect(attempts.begin('u1', 46 * MIN - 1)).toBeNull();
    expect(attempts.begin('u1', 46 * MIN)).not.toBeNull();
  });
  it('an attempt that ends in another error is not a failure, but never clears the locks (review 2)', () => {
    const attempts = new SecondFactorAttempts();
    lockAt(attempts, 0);
    lockAt(attempts, 15 * MIN);
    // e.g. `confirm` on an enrolled account answers 409: the attempt is forgiven, the locks stay.
    attempts.forgive(attempts.begin('u1', 30 * MIN)!, 30 * MIN);
    lockAt(attempts, 31 * MIN);
    // Still the third lock within 24 hours: 24 hours.
    expect(attempts.begin('u1', 46 * MIN)).toBeNull();
    expect(attempts.begin('u1', 31 * MIN + 24 * 60 * MIN - 1)).toBeNull();
    expect(attempts.begin('u1', 31 * MIN + 24 * 60 * MIN)).not.toBeNull();
  });

  it('an error on the attempt that reached the limit takes back its lock too', () => {
    const attempts = new SecondFactorAttempts();
    for (let i = 0; i < 4; i++) attempts.begin('u1', 0);
    attempts.forgive(attempts.begin('u1', 1)!, 1);
    // Four failures only: not locked, and that lock never counts toward the long lock.
    expect(attempts.begin('u1', 2)).not.toBeNull();
    expect(attempts.lockedFor('u1', 3)).toBe(15 * MIN - 1);
  });

  it('lockedFor says how long the account stays locked: the real wait, 15 minutes or 24 hours', () => {
    const attempts = new SecondFactorAttempts();
    expect(attempts.lockedFor('u1', 0)).toBe(0);
    lockAt(attempts, 0);
    expect(attempts.lockedFor('u1', MIN)).toBe(14 * MIN);
    lockAt(attempts, 15 * MIN);
    lockAt(attempts, 30 * MIN);
    expect(attempts.lockedFor('u1', 30 * MIN)).toBe(24 * 60 * MIN);
  });
});
