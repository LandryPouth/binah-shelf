import { COVER_LOOKUPS_PER_MINUTE, CoverBudget } from './cover-budget.js';

describe('CoverBudget', () => {
  it('allows 20 lookups a minute for the process, then refuses until the oldest is a minute old', () => {
    const budget = new CoverBudget();
    const t0 = Date.parse('2026-12-13T10:00:00Z');
    expect(COVER_LOOKUPS_PER_MINUTE).toBe(20);
    for (let i = 0; i < 20; i++) expect(budget.take(t0 + i * 1000)).toBe(true);
    expect(budget.take(t0 + 30_000)).toBe(false);
    expect(budget.take(t0 + 59_999)).toBe(false);
    // The first lookup is now a minute old: one more.
    expect(budget.take(t0 + 60_000)).toBe(true);
    expect(budget.take(t0 + 60_500)).toBe(false);
    expect(budget.take(t0 + 61_000)).toBe(true);
  });

  it('counts a refused lookup as none', () => {
    const budget = new CoverBudget(2);
    expect([budget.take(0), budget.take(1), budget.take(2), budget.take(3)]).toEqual([true, true, false, false]);
    expect(budget.take(60_000)).toBe(true);
  });
});
