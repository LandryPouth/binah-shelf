import { describe, expect, it } from 'vitest';
import {
  appLocale,
  doualaDay,
  formatCalendarDay,
  formatClock,
  formatClockRange,
  formatDate,
  formatDateTime,
  formatDayMonth,
  formatMonthYear,
  formatNumber,
  formatPrice,
  formatRelative,
  formatTime,
  languageName,
  priceDigits,
} from './format.ts';
import { formatHour } from './delivery.ts';
import { formatXaf } from './money.ts';

const NNBSP = ' ';
const NBSP = ' ';
// 23:30 UTC on 11/12/2026: already 00:30 on 12/12 in Douala (UTC+1 all year).
const LATE = '2026-12-11T23:30:00.000Z';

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

  it('formatNumber', () => {
    expect(formatNumber('en', 1250)).toBe('1,250');
    expect(formatNumber('fr', 1250)).toBe(`1${NNBSP}250`);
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
  });
});

describe('formatRelative', () => {
  const now = new Date('2026-12-12T10:00:00Z');

  it('days in the Douala calendar, both languages', () => {
    expect(formatRelative('en', '2026-12-11T10:00:00Z', now)).toBe('yesterday');
    expect(formatRelative('fr', '2026-12-11T10:00:00Z', now)).toBe('hier');
    expect(formatRelative('en', '2026-12-09T10:00:00Z', now)).toBe('3 days ago');
    expect(formatRelative('fr', '2026-12-09T10:00:00Z', now)).toBe('il y a 3 jours');
  });

  it('under a day: hours then minutes; one minute and two', () => {
    expect(formatRelative('en', '2026-12-12T07:00:00Z', now)).toBe('3 hours ago');
    expect(formatRelative('en', '2026-12-12T09:59:00Z', now)).toBe('1 minute ago');
    expect(formatRelative('en', '2026-12-12T09:58:00Z', now)).toBe('2 minutes ago');
    expect(formatRelative('en', '2026-12-12T09:59:30Z', now)).toBe('this minute');
  });
});

describe('formatClock', () => {
  it('fr as the boards (formatHour), en on a 24-hour clock', () => {
    expect(formatClock('fr', 540)).toBe(formatHour(540));
    expect(formatClock('fr', 1050)).toBe(formatHour(1050));
    expect(formatClock('en', 540)).toBe('9:00');
    expect(formatClock('en', 1050)).toBe('17:30');
    expect(formatClock('en', 1440)).toBe('24:00');
    expect(formatClockRange('en', 540, 1140)).toBe('9:00 – 19:00');
  });
});

describe('languageName', () => {
  it('in the page language, capitalised', () => {
    expect(languageName('fr', 'en')).toBe('Anglais');
    expect(languageName('en', 'fr')).toBe('French');
    expect(languageName('en', '!!')).toBe('!!');
  });
});
