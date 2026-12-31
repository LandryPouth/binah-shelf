import { copyTitle, formatCalendarDay, formatDate, formatDateTime, formatPrice, languageInSentence, languageName } from './format.js';

type Shared = {
  formatCalendarDay: (locale: string, day: string) => string;
  formatDate: (locale: string, value: string | number | Date) => string;
  formatDateTime: (locale: string, value: string | number | Date) => string;
  formatPrice: (locale: string, xaf: number) => string;
  languageName: (locale: string, code: string) => string;
  languageInSentence: (locale: string, code: string) => string;
  copyTitle: (locale: string, title: string, language: string | null | undefined, quantity?: number) => string;
};

/** Story 15-15's table: a locale, a language, a quantity, and the short form of « Deep Work ». */
const COPIES: Array<[string, string | null | undefined, number, string]> = [
  ['fr', 'en', 1, 'Deep Work (anglais)'],
  ['fr', 'fr', 1, 'Deep Work'],
  ['en', 'fr', 1, 'Deep Work (French)'],
  ['en', 'en', 1, 'Deep Work'],
  ['fr', 'de', 1, 'Deep Work (allemand)'],
  ['en', 'de', 1, 'Deep Work (German)'],
  ['fr', null, 1, 'Deep Work'],
  ['fr', undefined, 1, 'Deep Work'],
  ['fr', 'en', 2, 'Deep Work (anglais, ×2)'],
  ['fr', 'fr', 2, 'Deep Work (×2)'],
  ['en', null, 3, 'Deep Work (×3)'],
];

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

  it('a chosen copy’s short form: the language only when it differs, then the quantity (story 15-15)', () => {
    for (const [locale, language, quantity, expected] of COPIES) expect(copyTitle(locale, 'Deep Work', language, quantity)).toBe(expected);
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
      for (const code of ['fr', 'en', 'de', 'es', 'sw', '!!']) {
        expect(languageName(locale, code)).toBe(shared.languageName(locale, code));
        expect(languageInSentence(locale, code)).toBe(shared.languageInSentence(locale, code));
      }
      for (const [, language, quantity] of COPIES) expect(copyTitle(locale, 'Deep Work', language, quantity)).toBe(shared.copyTitle(locale, 'Deep Work', language, quantity));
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
