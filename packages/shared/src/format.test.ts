import { describe, expect, it } from 'vitest';
import {
  appLocale,
  doualaDay,
  doualaMinutes,
  formatCalendarDay,
  formatClock,
  formatClockAt,
  formatClockRange,
  formatDate,
  formatDateTime,
  formatDayMonth,
  formatMonth,
  formatMonthYear,
  formatPrice,
  formatPriceRange,
  formatTime,
  formatWeekdayDate,
  formatWeekdayInSentence,
  copyTitle,
  languageInSentence,
  languageName,
  priceDigits,
} from './format.ts';
import { formatHour } from './delivery.ts';
import { formatXaf } from './money.ts';

const NNBSP = ' ';
const NBSP = ' ';
// 23:30 UTC on 11/12/2026: already 00:30 on 12/12 in Douala (UTC+1 all year).
const LATE = '2026-12-11T23:30:00.000Z';

describe('formatPriceRange (story 16-01)', () => {
  it('fr: « 3 800 – 7 500 F », one currency mark, en dash between narrow no-break spaces', () => {
    expect(formatPriceRange('fr', 3800, 7500)).toBe(`3${NNBSP}800${NNBSP}–${NNBSP}7${NNBSP}500${NNBSP}F`);
  });

  it('en: « 3,800 – 7,500 FCFA »', () => {
    expect(formatPriceRange('en', 3800, 7500)).toBe(`3,800${NNBSP}–${NNBSP}7,500${NBSP}FCFA`);
  });

  it('equal bounds: exactly formatPrice, in both languages', () => {
    expect(formatPriceRange('fr', 6500, 6500)).toBe(formatPrice('fr', 6500));
    expect(formatPriceRange('en', 6500, 6500)).toBe(formatPrice('en', 6500));
  });

  it('an unknown locale reads as French', () => {
    expect(formatPriceRange('de', 3800, 7500)).toBe(formatPriceRange('fr', 3800, 7500));
  });
});

describe('formatPrice fr and en', () => {
  it('fr is formatXaf unchanged: « 7 500 F »', () => {
    expect(formatPrice('fr', 7500)).toBe(`7${NNBSP}500${NNBSP}F`);
    expect(formatPrice('fr', 7500)).toBe(formatXaf(7500));
  });

  it('en: « 7,500 FCFA »', () => {
    expect(formatPrice('en', 7500)).toBe(`7,500${NBSP}FCFA`);
    expect(formatPrice('en', 1250000)).toBe(`1,250,000${NBSP}FCFA`);
    expect(formatPrice('en', 950)).toBe(`950${NBSP}FCFA`);
    expect(formatPrice('en', -2500)).toBe(`-2,500${NBSP}FCFA`);
  });

  it('an unknown locale reads as French; a fraction is refused in both', () => {
    expect(formatPrice('de', 7500)).toBe(formatXaf(7500));
    expect(appLocale(undefined)).toBe('fr');
    expect(() => formatPrice('en', 7500.5)).toThrow(RangeError);
  });

  it('priceDigits groups as the language writes', () => {
    expect(priceDigits('fr', 25000)).toBe(`25${NNBSP}000`);
    expect(priceDigits('en', 25000)).toBe('25,000');
  });
});

describe('formatDateTime pins Africa/Douala', () => {
  it('23:30 UTC on 11/12 is « 12 Dec 2026, 00:30 » / « 12 déc. 2026, 00:30 »', () => {
    expect(formatDateTime('en', LATE)).toBe('12 Dec 2026, 00:30');
    expect(formatDateTime('fr', LATE)).toBe('12 déc. 2026, 00:30');
  });

  it('date, day-month and time alone, same zone', () => {
    expect(formatDate('en', LATE)).toBe('12 Dec 2026');
    expect(formatDate('fr', LATE)).toBe('12 déc. 2026');
    expect(formatDayMonth('en', LATE)).toBe('12 Dec');
    expect(formatTime('en', LATE)).toBe('00:30');
    expect(formatTime('fr', '2026-07-01T13:05:00Z')).toBe('14:05');
    expect(doualaDay(LATE)).toBe('2026-12-12');
  });

  it('no daylight saving: UTC+1 in July as in December', () => {
    expect(formatTime('en', '2026-07-15T23:30:00Z')).toBe('00:30');
  });

  it('calendar days read as the day they name, whatever the zone', () => {
    expect(formatCalendarDay('fr', '2026-12-26')).toBe('26 déc.');
    expect(formatCalendarDay('en', '2026-12-26')).toBe('26 Dec');
    expect(formatCalendarDay('en', '2026-12-26', { year: true })).toBe('26 Dec 2026');
    expect(formatMonthYear('fr', '2026-11-01')).toBe('novembre 2026');
    expect(formatMonthYear('en', '2026-11-01')).toBe('November 2026');
    // formatMonth: the year only when it is not Douala's current year (23:30 UTC on 31 Dec is January in Douala).
    const march = new Date('2026-03-01T12:00:00.000Z');
    expect(formatMonth('fr', '2025-12-31T23:30:00.000Z', march)).toBe('janvier');
    expect(formatMonth('en', '2025-12-31T23:30:00.000Z', march)).toBe('January');
    expect(formatMonth('fr', '2025-12-31T22:30:00.000Z', march)).toBe('décembre 2025');
    expect(formatMonth('en', '2025-12-31T22:30:00.000Z', march)).toBe('December 2025');
  });
});

describe('a board eyebrow: weekday date and the time in Douala', () => {
  // 10:05 UTC on 2/12/2026 is Wednesday, 11:05 in Douala.
  const NOW = '2026-12-02T10:05:00.000Z';

  it('weekday date, capitalised, in each language', () => {
    expect(formatWeekdayDate('fr', NOW)).toBe('Mercredi 2 décembre');
    expect(formatWeekdayDate('en', NOW)).toBe('Wednesday 2 December');
    expect(formatWeekdayInSentence('fr', NOW)).toBe('mercredi 2 décembre');
    expect(formatWeekdayInSentence('en', NOW)).toBe('Wednesday 2 December');
  });

  it('minutes after midnight in Douala, across midnight', () => {
    expect(doualaMinutes(NOW)).toBe(665);
    expect(formatClock('en', doualaMinutes(NOW))).toBe('11:05');
    expect(formatClock('fr', doualaMinutes(NOW))).toBe(formatHour(665));
    expect(doualaMinutes(LATE)).toBe(30);
  });

  it('a clock reading keeps its minutes: « 12 h 00 », « 00:30 »', () => {
    expect(formatClockAt('fr', NOW)).toBe('11 h 05');
    expect(formatClockAt('en', NOW)).toBe('11:05');
    expect(formatClockAt('fr', '2026-12-02T11:00:00Z')).toBe('12 h 00');
    expect(formatClockAt('en', LATE)).toBe('00:30');
  });

  it('English writes the hour with two digits everywhere, like formatTime: « 09:05 » (review 2 P3)', () => {
    const morning = '2026-12-02T08:05:00Z';
    expect(formatClockAt('en', morning)).toBe('09:05');
    expect(formatClockAt('en', morning)).toBe(formatTime('en', morning));
    expect(formatClock('en', 545)).toBe('09:05');
  });
});

describe('an invalid date is refused, never « Invalid Date » on a screen', () => {
  it('throws a RangeError naming the value', () => {
    expect(() => formatDate('en', 'not a date')).toThrow(new RangeError('not a date: not a date'));
    expect(() => formatDateTime('fr', Number.NaN)).toThrow(RangeError);
    expect(() => formatWeekdayDate('en', new Date('nope'))).toThrow(RangeError);
    expect(() => doualaMinutes('')).toThrow(RangeError);
  });
});

describe('formatClock', () => {
  it('fr as the boards (formatHour), en on a 24-hour clock', () => {
    expect(formatClock('fr', 540)).toBe(formatHour(540));
    expect(formatClock('fr', 1050)).toBe(formatHour(1050));
    expect(formatClock('en', 540)).toBe('09:00');
    expect(formatClock('en', 1050)).toBe('17:30');
    expect(formatClock('en', 1440)).toBe('24:00');
    expect(formatClockRange('en', 540, 1140)).toBe('09:00 – 19:00');
  });
});

describe('languageName', () => {
  it('in the page language, capitalised', () => {
    expect(languageName('fr', 'en')).toBe('Anglais');
    expect(languageName('en', 'fr')).toBe('French');
    expect(languageName('en', '!!')).toBe('!!');
  });
});

describe('copyTitle (story 15-15: the short form of a chosen copy)', () => {
  it('names the language only when it differs from the sentence’s, French in lower case', () => {
    expect(copyTitle('fr', 'Deep Work', 'en')).toBe('Deep Work (anglais)');
    expect(copyTitle('fr', 'Deep Work', 'fr')).toBe('Deep Work');
    expect(copyTitle('en', 'Deep Work', 'fr')).toBe('Deep Work (French)');
    expect(copyTitle('en', 'Deep Work', 'en')).toBe('Deep Work');
    expect(copyTitle('fr', 'Deep Work', 'de')).toBe('Deep Work (allemand)');
  });

  it('nothing for a language unknown or absent; the quantity inside the same brackets', () => {
    expect(copyTitle('fr', 'Deep Work', null)).toBe('Deep Work');
    expect(copyTitle('fr', 'Deep Work', undefined)).toBe('Deep Work');
    expect(copyTitle('fr', 'Deep Work', 'en', 2)).toBe('Deep Work (anglais, ×2)');
    expect(copyTitle('en', 'Deep Work', null, 2)).toBe('Deep Work (×2)');
    expect(languageInSentence('fr', 'fr')).toBe('français');
  });
});
