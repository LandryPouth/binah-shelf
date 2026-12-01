import { doualaDay, weekStart } from './home-week.js';

describe('weekStart (Africa/Douala, UTC+1)', () => {
  it('is midnight in Douala six days before today', () => {
    // 30/11 at 12:00 in Douala (11:00 UTC): the week starts on 24/11 at 00:00 Douala, 23/11 23:00 UTC.
    expect(weekStart(new Date('2026-11-30T11:00:00Z')).toISOString()).toBe('2026-11-23T23:00:00.000Z');
  });

  it('follows the Douala day, not the UTC day', () => {
    // 30/11 at 23:30 UTC is already 01/12 at 00:30 in Douala: the week starts on 25/11 Douala.
    expect(weekStart(new Date('2026-11-30T23:30:00Z')).toISOString()).toBe('2026-11-24T23:00:00.000Z');
    // 30/11 at 22:59 UTC is still 30/11 in Douala.
    expect(weekStart(new Date('2026-11-30T22:59:59Z')).toISOString()).toBe('2026-11-23T23:00:00.000Z');
  });

  it('a Douala midnight starts the day it begins', () => {
    expect(weekStart(new Date('2026-11-30T23:00:00Z')).toISOString()).toBe('2026-11-24T23:00:00.000Z');
  });
});

describe('doualaDay (the key of the daily rotation)', () => {
  it('is the calendar day in Douala, which turns at 23:00 UTC', () => {
    expect(doualaDay(new Date('2026-12-01T09:00:00Z'))).toBe('2026-12-01');
    expect(doualaDay(new Date('2026-12-01T22:59:59.999Z'))).toBe('2026-12-01');
    expect(doualaDay(new Date('2026-12-01T23:00:00Z'))).toBe('2026-12-02');
    expect(doualaDay(new Date('2026-11-30T23:30:00Z'))).toBe('2026-12-01');
  });
});
