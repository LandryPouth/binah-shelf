import { OPEN_LIBRARY_LOOKUPS_PER_MINUTE, OpenLibraryBudget } from './open-library-budget.js';

describe('OpenLibraryBudget', () => {
  it('allows 15 lookups a minute for the process, then refuses until the oldest is a minute old', () => {
    const budget = new OpenLibraryBudget();
    const t0 = Date.parse('2026-12-13T10:00:00Z');
    expect(OPEN_LIBRARY_LOOKUPS_PER_MINUTE).toBe(15);
    for (let i = 0; i < 15; i++) expect(budget.take(t0 + i * 1000)).toBe(true);
    expect(budget.take(t0 + 30_000)).toBe(false);
    expect(budget.take(t0 + 59_999)).toBe(false);
    // The first lookup is now a minute old: one more.
    expect(budget.take(t0 + 60_000)).toBe(true);
    expect(budget.take(t0 + 60_500)).toBe(false);
    expect(budget.take(t0 + 61_000)).toBe(true);
  });

  it('counts a refused lookup as none', () => {
    const budget = new OpenLibraryBudget(2);
    expect([budget.take(0), budget.take(1), budget.take(2), budget.take(3)]).toEqual([true, true, false, false]);
    expect(budget.take(60_000)).toBe(true);
  });

  it('a background job takes half the minute at most: the covers always find the rest (15-05 review P2-1)', () => {
    const budget = new OpenLibraryBudget();
    for (let i = 0; i < 7; i++) expect(budget.take(i, 'half')).toBe(true);
    expect(budget.take(10, 'half')).toBe(false);
    for (let i = 0; i < 8; i++) expect(budget.take(20 + i)).toBe(true);
    expect(budget.take(30)).toBe(false);
  });
});
