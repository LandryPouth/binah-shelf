import { SECOND_FACTOR_ATTEMPT_LIMIT, SECOND_FACTOR_LOCK_MS, SecondFactorAttempts } from './second-factor-attempts.js';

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
});
