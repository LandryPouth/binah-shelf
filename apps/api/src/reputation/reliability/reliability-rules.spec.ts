import { ReliabilityFaultKind } from '../../generated/prisma/enums.js';
import { countsUntil, FAULT_HALF_POINTS, levelOf, RELIABILITY_SINCE, yearBefore } from './reliability-rules.js';

describe('reliability rules (story 18-01)', () => {
  it('has one table for both parties: a weight per kind of fault, no party in it', () => {
    // In half points: 1, 1 (2 with bad faith), 0.5 and 1 of the spec's table.
    expect(FAULT_HALF_POINTS).toEqual({ DISPUTE_LOST: 2, DISPUTE_BAD_FAITH: 4, ACCEPT_DEADLINE_MISSED: 1, LISTING_MISLEADING: 2 });
    expect(Object.keys(FAULT_HALF_POINTS).sort()).toEqual(Object.values(ReliabilityFaultKind).sort());
    expect(levelOf.length).toBe(2);
  });

  it('is new and neutral under 3 handed over and weighted faults together', () => {
    expect(levelOf(0, 0)).toBe('NEW');
    expect(levelOf(2, 0)).toBe('NEW');
    // 1 order and 1.5 points of faults: 2.5.
    expect(levelOf(1, 3)).toBe('NEW');
    expect(levelOf(0, 5)).toBe('NEW');
    expect(levelOf(0, 6)).toBe('TO_WATCH');
    expect(levelOf(3, 0)).toBe('VERY_RELIABLE');
  });

  it('reads « very reliable » for 5 orders and no fault', () => {
    expect(levelOf(5, 0)).toBe('VERY_RELIABLE');
  });

  it('holds both thresholds exactly, where a float would decide', () => {
    // (3 + 2.7) / (3 + 3) is exactly 0.95; (1 + 2.7) / (1 + 0.5 + 3)… stays under.
    expect(levelOf(3, 0)).toBe('VERY_RELIABLE');
    // (11 + 2.7) / (11 + 1 + 3) = 0.9133…
    expect(levelOf(11, 2)).toBe('RELIABLE');
    // 2h = 19p + 6 with p in half points: h = 12.5 has no integer; p = 2 gives h = 22.
    expect(levelOf(22, 2)).toBe('VERY_RELIABLE');
    expect(levelOf(21, 2)).toBe('RELIABLE');
    // 6h + 6 = 17p: p = 6 gives h = 16.
    expect(levelOf(16, 6)).toBe('RELIABLE');
    expect(levelOf(15, 6)).toBe('TO_WATCH');
  });

  it('gives the same answer as the fractions of the spec', () => {
    const wrong: string[] = [];
    for (let handed = 0; handed <= 200; handed++) {
      for (let half = 0; half <= 40; half++) {
        // rate = (h + 2.7) / (h + p/2 + 3), both sides of the fraction times 10.
        const top = 10 * handed + 27;
        const bottom = 10 * handed + 5 * half + 30;
        const expected = handed + half / 2 < 3 ? 'NEW' : 100 * top >= 95 * bottom ? 'VERY_RELIABLE' : 100 * top >= 85 * bottom ? 'RELIABLE' : 'TO_WATCH';
        if (levelOf(handed, half) !== expected) wrong.push(`${handed}/${half}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('counts a fact until the same day a year later (UTC)', () => {
    expect(countsUntil(new Date('2027-03-03T22:15:00Z')).toISOString()).toBe('2028-03-03T22:15:00.000Z');
    expect(countsUntil(new Date('2028-02-29T10:00:00Z')).toISOString()).toBe('2029-03-01T10:00:00.000Z');
    expect(yearBefore(new Date('2028-03-03T22:15:00Z')).toISOString()).toBe('2027-03-03T22:15:00.000Z');
  });

  it('starts counting on a fixed day, at midnight in Douala', () => {
    expect(RELIABILITY_SINCE.toISOString()).toBe('2027-01-01T23:00:00.000Z');
  });
});
