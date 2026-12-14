import { AccountAllowances, OPEN_LIBRARY_REQUESTS_PER_ACCOUNT_MINUTE } from './account-allowance.js';

describe('AccountAllowances (story 15-07 review, P1)', () => {
  it('an account spends at most its share a minute; another account keeps its own; a minute later it has it again', () => {
    const allowances = new AccountAllowances();
    const a = allowances.for('a');
    for (let i = 0; i < OPEN_LIBRARY_REQUESTS_PER_ACCOUNT_MINUTE; i++) expect(a.take(1_000)).toBe(true);
    expect(a.take(1_000)).toBe(false);
    expect(allowances.for('b').take(1_000)).toBe(true);
    expect(a.take(61_001)).toBe(true);
  });
});
