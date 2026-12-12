import { describe, expect, it } from 'vitest';
import { acceptCountdown, doualaWeekday } from './parcels.ts';

const NOW = new Date('2026-11-27T09:00:00Z');
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

describe('acceptCountdown (story 07-06)', () => {
  it('« Il reste 1 h 40 », urgent under 2 h', () => {
    expect(acceptCountdown(at(100), NOW)).toEqual({ overdue: false, hours: 1, minutes: 40, urgent: true });
    expect(acceptCountdown(at(119.2), NOW)).toEqual({ overdue: false, hours: 2, minutes: 0, urgent: false });
    expect(acceptCountdown(at(180).toISOString(), NOW)).toEqual({ overdue: false, hours: 3, minutes: 0, urgent: false });
    expect(acceptCountdown(at(0.5), NOW)).toEqual({ overdue: false, hours: 0, minutes: 1, urgent: true });
  });

  it('past the deadline: overdue, how late', () => {
    expect(acceptCountdown(at(0), NOW)).toEqual({ overdue: true, hours: 0, minutes: 0, urgent: false });
    expect(acceptCountdown(at(-75.9), NOW)).toEqual({ overdue: true, hours: 1, minutes: 15, urgent: false });
  });
});

describe('doualaWeekday', () => {
  it('the day in Douala, not in UTC', () => {
    expect(doualaWeekday(new Date('2026-11-27T23:30:00Z'), 'fr-FR')).toBe('samedi 28 novembre');
    expect(doualaWeekday(NOW, 'en-GB')).toBe('Friday 27 November');
  });
});
