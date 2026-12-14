import { isAdminOnly } from './roles.js';

describe('isAdminOnly: the guichet routes, hidden and behind the second factor (story 10-07)', () => {
  it('ADMIN alone, even repeated, is the guichet (review 1)', () => {
    expect(isAdminOnly(['ADMIN'])).toBe(true);
    expect(isAdminOnly(['ADMIN', 'ADMIN'])).toBe(true);
  });

  it('a route another role may call, or no role at all, is not', () => {
    expect(isAdminOnly(['ADMIN', 'SELLER'])).toBe(false);
    expect(isAdminOnly(['SELLER'])).toBe(false);
    expect(isAdminOnly([])).toBe(false);
  });
});
