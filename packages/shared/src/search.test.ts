import { describe, expect, it } from 'vitest';
import { SEARCH_RULES, searchQueryText } from './search.ts';

describe('searchQueryText', () => {
  it('trims and collapses spaces', () => {
    expect(searchQueryText('  Une   vie de boy ')).toBe('Une vie de boy');
  });

  it('refuses blank and too long queries, counted after trimming', () => {
    expect(searchQueryText(undefined)).toBeNull();
    expect(searchQueryText('   ')).toBeNull();
    expect(searchQueryText('a'.repeat(SEARCH_RULES.queryMax + 1))).toBeNull();
    expect(searchQueryText(` ${'a'.repeat(SEARCH_RULES.queryMax)} `)).toBe('a'.repeat(SEARCH_RULES.queryMax));
  });
});
