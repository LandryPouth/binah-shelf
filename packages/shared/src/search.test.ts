import { describe, expect, it } from 'vitest';
import { SEARCH_RULES, searchQueryText, suggestQueryText } from './search.ts';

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

  it('refuses a control character, as the API does; tabs and line breaks are spaces', () => {
    expect(searchQueryText('ab\u0000')).toBeNull();
    expect(searchQueryText('mongo\u001bbeti')).toBeNull();
    expect(searchQueryText('oyono\u007f')).toBeNull();
    expect(searchQueryText('oyono\t\nbeti')).toBe('oyono beti');
  });
});

describe('suggestQueryText', () => {
  it('asks from the shared minimum, read like the search', () => {
    expect(suggestQueryText('m')).toBeNull();
    expect(suggestQueryText(' m  ')).toBeNull();
    expect(suggestQueryText('mo')).toBe('mo');
    expect(suggestQueryText('  mongo   beti ')).toBe('mongo beti');
    expect(suggestQueryText('a'.repeat(SEARCH_RULES.queryMax + 1))).toBeNull();
  });
});
