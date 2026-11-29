import { escapeLike, readSearchQuery, swappedLetters } from './search-query.js';

describe('readSearchQuery', () => {
  it('refuses empty, blank, too long and non-string queries', () => {
    expect(readSearchQuery('')).toBeNull();
    expect(readSearchQuery('   ')).toBeNull();
    expect(readSearchQuery('a'.repeat(101))).toBeNull();
    expect(readSearchQuery(undefined)).toBeNull();
    expect(readSearchQuery(['oyono', 'beti'])).toBeNull();
    expect(readSearchQuery('a'.repeat(100))).not.toBeNull();
  });

  it('counts the length after trimming', () => {
    expect(readSearchQuery(`  ${'a'.repeat(100)}  `)).not.toBeNull();
  });

  it('reads an ISBN-13 with or without hyphens and spaces', () => {
    for (const raw of ['978-2-490155-00-0', '9782490155000', ' 978 2 490155 00 0 ']) {
      expect(readSearchQuery(raw)).toMatchObject({ kind: 'isbn', digits: '9782490155000' });
    }
    // 10 digits (ISBN-10) or 12 digits are words, not an ISBN.
    expect(readSearchQuery('2-490155-00-1')).toMatchObject({ kind: 'words' });
    expect(readSearchQuery('978249015500')).toMatchObject({ kind: 'words' });
  });

  it('splits words, collapses spaces and drops linking words', () => {
    expect(readSearchQuery('  Une   vie de   boy ')).toEqual({ kind: 'words', text: 'Une vie de boy', words: ['vie', 'boy'] });
    expect(readSearchQuery('Le Vieux Nègre et la médaille')).toMatchObject({ words: ['Vieux', 'Nègre', 'médaille'] });
  });

  it('keeps linking words when nothing else is left', () => {
    expect(readSearchQuery('de la')).toMatchObject({ words: ['de', 'la'] });
  });

  it('keeps at most six words', () => {
    expect(readSearchQuery('un deux trois quatre cinq six sept huit')?.kind).toBe('words');
    const q = readSearchQuery('alpha bravo charlie delta echo foxtrot golf');
    expect(q).toMatchObject({ words: ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot'] });
  });
});

describe('escapeLike', () => {
  it('escapes the LIKE wildcards and the escape character', () => {
    expect(escapeLike('cent_pour%cent \\ fin')).toBe('cent\\_pour\\%cent \\\\ fin');
    expect(escapeLike("o'brien")).toBe("o'brien");
  });
});

describe('swappedLetters', () => {
  it('lists each swap of two neighbouring letters, never the word itself', () => {
    expect(swappedLetters('oyoon')).toContain('oyono');
    expect(swappedLetters('abc')).toEqual(['bac', 'acb']);
    expect(swappedLetters('aa')).toEqual([]);
  });
});
