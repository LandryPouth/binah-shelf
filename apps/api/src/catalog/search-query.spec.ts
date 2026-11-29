import { escapeLike, oneEditPatterns, readSearchQuery } from './search-query.js';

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

describe('oneEditPatterns', () => {
  /** Postgres `LIKE` with `\` as escape character, enough to read the patterns back. */
  const like = (pattern: string, text: string) => {
    let source = '^';
    for (let i = 0; i < pattern.length; i++) {
      const char = pattern[i]!;
      const literal = char === '\\' ? pattern[++i]! : null;
      if (literal !== null) source += literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      else source += char === '%' ? '.*' : char === '_' ? '.' : char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
    return new RegExp(`${source}$`, 'u').test(text);
  };
  const finds = (typed: string, target: string) => oneEditPatterns(typed).some((p) => like(`%${p}%`, target));

  it('finds the word one edit away: wrong, extra, missing or swapped letter', () => {
    expect(finds('oyxno', 'oyono')).toBe(true);
    expect(finds('oyonno', 'oyono')).toBe(true);
    expect(finds('medalle', 'medaille')).toBe(true);
    expect(finds('oyoon', 'oyono')).toBe(true);
  });

  it('does not reach two edits', () => {
    expect(finds('oyxnp', 'oyono')).toBe(false);
    expect(finds('bexyla', 'beyala')).toBe(false);
  });

  it('gives only the word below 5 letters or above 30, escaped', () => {
    expect(oneEditPatterns('boi')).toEqual(['boi']);
    expect(oneEditPatterns('a'.repeat(31))).toEqual(['a'.repeat(31)]);
    expect(oneEditPatterns('r%c_t')).toContain('r\\%c\\_t');
    expect(oneEditPatterns('r%c_t').every((p) => !/(^|[^\\])%/.test(p))).toBe(true);
  });
});
