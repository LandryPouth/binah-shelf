import { formatCalendarDay, formatDate, formatDateTime, formatPrice } from './format.js';

type Shared = {
  formatCalendarDay: (locale: string, day: string) => string;
  formatDate: (locale: string, value: string | number | Date) => string;
  formatDateTime: (locale: string, value: string | number | Date) => string;
  formatPrice: (locale: string, xaf: number) => string;
};

// 23:30 UTC on 11/12/2026: already 00:30 on 12/12 in Douala (criterion 3).
const LATE = '2026-12-11T23:30:00.000Z';

describe('the API writes dates and prices as the screens do (story 12-03)', () => {
  it('dates through formatDate: Douala’s day, in both languages (criterion 4)', () => {
    expect(formatDate('en', LATE)).toBe('12 Dec 2026');
    expect(formatDate('fr', LATE)).toBe('12 déc. 2026');
    expect(formatDateTime('en', LATE)).toBe('12 Dec 2026, 00:30');
    expect(formatDateTime('fr', LATE)).toBe('12 déc. 2026, 00:30');
    expect(formatCalendarDay('fr', '2026-12-26')).toBe('26 déc.');
    expect(formatPrice('en', 7500)).toBe('7,500 FCFA');
    expect(formatPrice('fr', 7500)).toBe('7 500 F');
    expect(() => formatPrice('fr', 7.5)).toThrow(RangeError);
  });

  it('is the copy of packages/shared/src/format.ts: the same output for every case', async () => {
    // A variable specifier: the API's build never compiles packages/shared.
    const specifier = '@binah/shared';
    const shared = (await import(specifier)) as Shared;
    const moments = [LATE, '2026-01-01T00:00:00Z', '2026-06-30T22:59:59Z', '2027-03-05T11:05:00Z'];
    const days = ['2026-12-26', '2026-01-01', '2027-02-28'];
    const prices = [0, 5, 950, 7500, 12_000, 1_250_000, -2500];
    for (const locale of ['fr', 'en']) {
      for (const at of moments) {
        expect(formatDate(locale, at)).toBe(shared.formatDate(locale, at));
        expect(formatDateTime(locale, at)).toBe(shared.formatDateTime(locale, at));
      }
      for (const day of days) expect(formatCalendarDay(locale, day)).toBe(shared.formatCalendarDay(locale, day));
      for (const xaf of prices) expect(formatPrice(locale, xaf)).toBe(shared.formatPrice(locale, xaf));
      // An invalid value: the same RangeError, word for word (review 2 P3).
      for (const bad of ['not-a-date', Number.NaN]) {
        expect(() => formatDate(locale, bad)).toThrow(new RangeError(`not a date: ${String(bad)}`));
        expect(() => shared.formatDate(locale, bad)).toThrow(new RangeError(`not a date: ${String(bad)}`));
        expect(() => formatDateTime(locale, bad)).toThrow(RangeError);
      }
    }
  }, 20_000);
});
