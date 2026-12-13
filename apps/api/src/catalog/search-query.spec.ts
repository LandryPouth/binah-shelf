import { decodeCursor, encodeCursor, searchScope, escapeLike, oneEditAnchors, oneEditPatterns, QUERY_MAX_LENGTH, readSearchQuery, SEARCH_MAX_PAGE, SEARCH_PAGE_SIZE, SUGGEST_MIN_LENGTH } from './search-query.js';

describe('search bounds', () => {
  it('match the ones the web reads (packages/shared)', async () => {
    // A variable specifier, as for the account rules: the API's build never compiles packages/shared.
    const shared = '@binah/shared';
    const { SEARCH_RULES } = (await import(shared)) as { SEARCH_RULES: { queryMax: number; suggestMin: number; pageSize: number; maxPage: number } };
    expect({ queryMax: QUERY_MAX_LENGTH, suggestMin: SUGGEST_MIN_LENGTH, pageSize: SEARCH_PAGE_SIZE, maxPage: SEARCH_MAX_PAGE }).toEqual(SEARCH_RULES);
  }, 20_000);

  it('the web refuses the queries the API refuses, control characters included', async () => {
    const shared = '@binah/shared';
    const { searchQueryText } = (await import(shared)) as { searchQueryText: (raw: string) => string | null };
    for (const raw of ['ab\u0000', 'mongo\u001bbeti', 'oyono\u007f', 'oyono\tbeti', '   ', 'a'.repeat(101), 'vie de boy']) {
      expect(searchQueryText(raw) === null, JSON.stringify(raw)).toBe(readSearchQuery(raw) === null);
    }
  }, 20_000);
});

describe('readSearchQuery', () => {
  it('refuses empty, blank, too long and non-string queries', () => {
    expect(readSearchQuery('')).toBeNull();
    expect(readSearchQuery('   ')).toBeNull();
    expect(readSearchQuery('a'.repeat(101))).toBeNull();
    expect(readSearchQuery(undefined)).toBeNull();
    expect(readSearchQuery(['oyono', 'beti'])).toBeNull();
    expect(readSearchQuery('a'.repeat(100))).not.toBeNull();
  });

  it('refuses a control character: a NUL byte is a Postgres error (22021), not a search', () => {
    for (const raw of ['ab\u0000', '\u0000', 'mongo\u001bbeti', 'oyono\u007f']) expect(readSearchQuery(raw), JSON.stringify(raw)).toBeNull();
    expect(readSearchQuery('oyono\t\r\nbeti')).toMatchObject({ text: 'oyono beti' });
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

  it('every text one edit away keeps one of the anchors (the prefilter never drops a match)', () => {
    const alphabet = 'abcdeéz';
    for (const word of ['oyono', 'beyala', 'mongob', 'medaille', 'harmattan', 'abcdefghijklmnopqrstuvwxyzabcd']) {
      const letters = Array.from(word);
      const variants = new Set<string>();
      for (let i = 0; i <= letters.length; i++) {
        for (const c of alphabet) {
          if (i < letters.length) variants.add([...letters.slice(0, i), c, ...letters.slice(i + 1)].join('')); // wrong letter
          variants.add([...letters.slice(0, i), c, ...letters.slice(i)].join('')); // extra letter
        }
        if (i < letters.length) variants.add([...letters.slice(0, i), ...letters.slice(i + 1)].join('')); // missing letter
        if (i < letters.length - 1) variants.add([...letters.slice(0, i), letters[i + 1]!, letters[i]!, ...letters.slice(i + 2)].join('')); // swap
      }
      const anchors = oneEditAnchors(word);
      expect(anchors.length).toBeGreaterThanOrEqual(2);
      for (const variant of variants) {
        const text = `x ${variant} y`;
        // The variant is found by the patterns of the word typed with that edit, and the
        // book's text (the real word) keeps an anchor of the typed word: check both ways.
        expect(oneEditAnchors(variant).some((anchor) => like(`%${anchor}%`, `x ${word} y`)) || Array.from(variant).length < 5 || Array.from(variant).length > 30, `${variant} → ${word}`).toBe(true);
        expect(anchors.some((anchor) => like(`%${anchor}%`, text)), `${word} → ${variant}`).toBe(true);
      }
    }
  });

  it('anchors have 3 letters or more from 6 letters on, so the trigram index can serve them', () => {
    for (const word of ['beyala', 'mongob', 'aabbcc', 'medaille', 'harmattan', 'abcdefghijklmnopqrstuvwxyzabcd']) {
      for (const anchor of oneEditAnchors(word)) expect(Array.from(anchor).length, `${word}: ${anchor}`).toBeGreaterThanOrEqual(3);
    }
    // 6 letters: both halves, plus the middle swap (the one edit that breaks both halves).
    expect(oneEditAnchors('beyala')).toEqual(['bey', 'ala', 'beayla']);
    // Two equal middle letters: swapping them changes nothing, no third anchor.
    expect(oneEditAnchors('aabbcc')).toEqual(['aab', 'bcc', 'aabbcc'].slice(0, 2));
    // 5 letters cannot have 3-letter anchors (a wrong middle letter leaves 2 on each side).
    expect(oneEditAnchors('oyono')).toEqual(['oy', 'no']);
  });

  it('has no anchors for a word matched exactly', () => {
    expect(oneEditAnchors('boi')).toEqual([]);
    expect(oneEditAnchors('a'.repeat(31))).toEqual([]);
  });

  it('gives only the word below 5 letters or above 30, escaped', () => {
    expect(oneEditPatterns('boi')).toEqual(['boi']);
    expect(oneEditPatterns('a'.repeat(31))).toEqual(['a'.repeat(31)]);
    expect(oneEditPatterns('r%c_t')).toContain('r\\%c\\_t');
    expect(oneEditPatterns('r%c_t').every((p) => !/(^|[^\\])%/.test(p))).toBe(true);
  });
});

describe('search cursor', () => {
  const cursor = {
    page: 2,
    sort: 'price-asc' as const,
    rank: 3,
    score: 0.4545454680919647,
    priceXaf: 3500,
    createdMs: 1_764_547_200_123,
    id: '0b9f3c1e-2d4a-4c6b-8e1f-9a7d5c3b1e2f',
    scope: 'AbCd_-12',
  };

  it('round-trips, the score to the last bit (it is compared for equality)', () => {
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it('carries every relevance rank of story 15-03 (0 to 15), never one above', () => {
    expect(decodeCursor(encodeCursor({ ...cursor, rank: 15 }))).toEqual({ ...cursor, rank: 15 });
    expect(decodeCursor(encodeCursor({ ...cursor, rank: 16 }))).toBeNull();
  });

  it("a shop's copies page with their own cursors: neither list takes the other's (story 04-10)", () => {
    expect(decodeCursor(encodeCursor(cursor, 'copy'), 'copy')).toEqual(cursor);
    expect(decodeCursor(encodeCursor(cursor, 'copy'))).toBeNull();
    expect(decodeCursor(encodeCursor(cursor), 'copy')).toBeNull();
  });

  it('refuses anything that is not one of ours', () => {
    const forge = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const id = cursor.id;
    const ms = cursor.createdMs;
    for (const raw of [
      '',
      'not base64!',
      'a'.repeat(241),
      forge({ page: 2 }),
      forge([2, 3, 0.5, 3500]),
      // The five fields of 06-01's cursor: no order, no publication.
      forge([2, 3, 0.5, 3500, id]),
      forge([0, 3, 0.5, 3500, id, 'relevance', ms]),
      forge([2, 4, 0.5, 3500, id, 'relevance', ms]),
      forge([2, 3, 2, 3500, id, 'relevance', ms]),
      forge([2, 3, 0.5, -1, id, 'relevance', ms]),
      forge([2, 3, 0.5, 3500, "x' OR 1=1 --", 'relevance', ms]),
      forge([2.5, 3, 0.5, 3500, id, 'relevance', ms]),
      forge([2, 3, 0.5, 3500, id, 'price', ms]),
      forge([2, 3, 0.5, 3500, id, 'relevance', -1]),
      forge([2, 3, 0.5, 3500, id, 'relevance', 1.5]),
      forge([2, 3, 0.5, 3500, id, 'relevance', '2026-12-01']),
      // 06-02's first cursor, bound to no search (review 06-02, P3-4).
      forge([2, 3, 0.5, 3500, id, 'relevance', ms]),
      forge([2, 3, 0.5, 3500, id, 'relevance', ms, 'short']),
      forge([2, 3, 0.5, 3500, id, 'relevance', ms, 'AbCd!-12']),
      forge([2, 3, 0.5, 3500, id, 'relevance', ms, 12345678]),
      // 06-02's last cursor, one per copy (story 04-10: the list is one item per book now): it
      // would continue after a listing id read as a book id, so it is refused, not misread.
      forge([2, 3, 0.5, 3500, id, 'relevance', ms, 'AbCd_-12']),
      forge(['x', 2, 3, 0.5, 3500, id, 'relevance', ms, 'AbCd_-12']),
    ]) {
      expect(decodeCursor(raw), raw).toBeNull();
    }
  });
});

describe('search scope (review 06-02, P3-4: a cursor continues the search it was made for)', () => {
  const none = { rayon: null, conditions: [], priceMin: null, priceMax: null, language: null, city: null, store: null };
  const query = (text: string) => readSearchQuery(text)!;

  it('is short, URL-safe and the same for the same search, whatever the conditions\' order', () => {
    const scope = searchScope(query('Oyono'), { ...none, conditions: ['NEW', 'GOOD'] });
    expect(scope).toMatch(/^[A-Za-z0-9_-]{8}$/);
    expect(searchScope(query('  oyono '), { ...none, conditions: ['GOOD', 'NEW'] })).toBe(scope);
  });

  it('differs for other words, another filter, or no words', () => {
    const base = searchScope(query('oyono'), none);
    const others = [
      searchScope(query('beti'), none),
      searchScope(null, none),
      searchScope(query('oyono'), { ...none, priceMin: 1000 }),
      searchScope(query('oyono'), { ...none, priceMax: 1000 }),
      searchScope(query('oyono'), { ...none, rayon: 'ROMANS' }),
      searchScope(query('oyono'), { ...none, conditions: ['NEW'] }),
      searchScope(query('oyono'), { ...none, language: 'en' }),
      searchScope(query('oyono'), { ...none, city: 'DOUALA' }),
      searchScope(query('oyono'), { ...none, store: 'page-237' }),
      // Story 15-03: the page's language orders the books, so /fr's cursor never continues /en.
      searchScope(query('oyono'), none, 'fr'),
      searchScope(query('oyono'), none, 'en'),
    ];
    expect(new Set([base, ...others]).size).toBe(others.length + 1);
  });
});
