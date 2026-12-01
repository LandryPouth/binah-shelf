import { monthOf } from './public-stores.service.js';

describe('monthOf: the month a shop opened, in Cameroon', () => {
  it('is the first day of the month', () => {
    expect(monthOf(new Date('2026-11-14T10:00:00Z'))).toBe('2026-11-01');
  });

  it('reads the date in Cameroon (UTC+1): 31 December at 23:30 UTC is already January there', () => {
    expect(monthOf(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
    expect(monthOf(new Date('2026-12-31T22:30:00Z'))).toBe('2026-12-01');
  });
});
