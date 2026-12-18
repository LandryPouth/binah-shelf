import { cleanIsbnPrefix, isbnPrefixSearch, typoCandidates } from './isbn-prefix.js';
import { isbn13Of } from './isbn.js';

describe('cleanIsbnPrefix (story 15-09: what the seller typed in the ISBN field)', () => {
  it('drops spaces and hyphens, keeps 4 to 13 digits', () => {
    expect(cleanIsbnPrefix('9782')).toBe('9782');
    expect(cleanIsbnPrefix(' 978-2 07 ')).toBe('978207');
    expect(cleanIsbnPrefix('9782070612758')).toBe('9782070612758');
  });

  it('refuses fewer than 4 or more than 13 characters, and anything not a digit', () => {
    expect(cleanIsbnPrefix('978')).toBeNull();
    expect(cleanIsbnPrefix('97820706127581')).toBeNull();
    expect(cleanIsbnPrefix('97a2')).toBeNull();
    expect(cleanIsbnPrefix('9782.07')).toBeNull();
    expect(cleanIsbnPrefix(undefined)).toBeNull();
    expect(cleanIsbnPrefix(['9782'])).toBeNull();
    expect(cleanIsbnPrefix('9'.repeat(200))).toBeNull();
  });

  it('accepts an X only as the 10th character (an ISBN-10), upper or lower case', () => {
    expect(cleanIsbnPrefix('080442957x')).toBe('080442957X');
    expect(cleanIsbnPrefix('08044X')).toBeNull();
    expect(cleanIsbnPrefix('080442957X1')).toBeNull();
  });
});

describe('isbnPrefixSearch (story 15-09: what the catalogue is asked)', () => {
  it('an ISBN-13 being typed: its prefix, and 978 + the digits while an ISBN-10 is still possible', () => {
    expect(isbnPrefixSearch('978207')).toEqual({ kind: 'prefix', prefixes: ['978207', '978978207'], exact: null });
    expect(isbnPrefixSearch('9791032')).toEqual({ kind: 'prefix', prefixes: ['9791032', '9789791032'], exact: null });
    expect(isbnPrefixSearch('97820708')).toEqual({ kind: 'prefix', prefixes: ['97820708', '97897820708'], exact: null });
    expect(isbnPrefixSearch('97820706127')).toEqual({ kind: 'prefix', prefixes: ['97820706127'], exact: null });
  });

  it('978/979 and up to 9 digits: also 978 + the digits (an old ISBN-10 of group 978 or 979, review 15-09)', () => {
    expect(isbnPrefixSearch('9781')).toEqual({ kind: 'prefix', prefixes: ['9781', '9789781'], exact: null });
  });

  it('a complete valid ISBN-10 of group 978 (Nigeria): the prefix and its ISBN-13, exactly (review 15-09)', () => {
    expect(isbnPrefixSearch('9781234563')).toEqual({ kind: 'prefix', prefixes: ['9781234563'], exact: '9789781234569' });
  });

  it('13 digits outside Bookland (« 987… »): a typo in the first digits, with its candidates (review 15-09)', () => {
    const typo = isbnPrefixSearch('9872708701236');
    expect(typo.kind).toBe('typo');
    if (typo.kind === 'typo') expect(typo.candidates).toContain('9782708701236');
  });

  it('digits not starting with 978/979, up to 9 of them: also 978 + the digits (an old ISBN-10)', () => {
    expect(isbnPrefixSearch('2070')).toEqual({ kind: 'prefix', prefixes: ['2070', '9782070'], exact: null });
    expect(isbnPrefixSearch('207061275')).toEqual({ kind: 'prefix', prefixes: ['207061275', '978207061275'], exact: null });
    // 11 digits that are no ISBN-13 being typed: nothing else to try.
    expect(isbnPrefixSearch('20706127581')).toEqual({ kind: 'prefix', prefixes: ['20706127581'], exact: null });
  });

  it('a complete valid ISBN-10: its ISBN-13, exactly', () => {
    expect(isbnPrefixSearch('2708701231')).toEqual({ kind: 'exact', isbn: '9782708701236' });
    expect(isbnPrefixSearch('080442957X')).toEqual({ kind: 'exact', isbn: '9780804429573' });
  });

  it('a complete valid ISBN-13: itself, exactly', () => {
    expect(isbnPrefixSearch('9782708701236')).toEqual({ kind: 'exact', isbn: '9782708701236' });
  });

  it('a complete ISBN with a wrong check digit: the typo candidates', () => {
    const typo13 = isbnPrefixSearch('9782708701231');
    expect(typo13.kind).toBe('typo');
    if (typo13.kind === 'typo') expect(typo13.candidates).toContain('9782708701236');
    const typo10 = isbnPrefixSearch('2708701230');
    expect(typo10.kind).toBe('typo');
    if (typo10.kind === 'typo') expect(typo10.candidates).toContain('9782708701236');
  });

  it('10 digits starting with 978/979 that are no valid ISBN-10: an ISBN-13 being typed only', () => {
    expect(isbnPrefixSearch('9782708701')).toEqual({ kind: 'prefix', prefixes: ['9782708701'], exact: null });
  });

  it('an X ISBN-10 with a wrong check digit is a typo', () => {
    expect(isbnPrefixSearch('080442958X').kind).toBe('typo');
  });
});

describe('typoCandidates (story 15-09: one digit changed, or two neighbours swapped, and valid)', () => {
  it('ISBN-13: every candidate is valid, differs by one digit or one neighbour swap, and the original is not one', () => {
    const typed = '9782708701231';
    const candidates = typoCandidates(typed);
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.length).toBeLessThanOrEqual(9 * 13 + 12);
    expect(candidates).not.toContain(typed);
    for (const c of candidates) {
      expect(isbn13Of(c)).toBe(c);
      const diffs = c.split('').map((d, i) => (d === typed[i] ? -1 : i)).filter((i) => i >= 0);
      const swap = diffs.length === 2 && diffs[1] === diffs[0]! + 1 && c[diffs[0]!] === typed[diffs[1]!] && c[diffs[1]!] === typed[diffs[0]!];
      expect(diffs.length === 1 || swap).toBe(true);
    }
    expect(new Set(candidates).size).toBe(candidates.length);
  });

  it('ISBN-13: finds a swap of two neighbours', () => {
    // 9782708701236 with its 5th and 6th digits swapped (7 and 0).
    expect(typoCandidates('9782078701236')).toContain('9782708701236');
  });

  it('ISBN-13: finds one wrong digit in the middle', () => {
    expect(typoCandidates('9782708751236')).toContain('9782708701236');
  });

  it('ISBN-10: the candidates are valid ISBN-10s, given as their ISBN-13s', () => {
    const candidates = typoCandidates('2708701230');
    expect(candidates).toContain('9782708701236');
    for (const c of candidates) expect(isbn13Of(c)).toBe(c);
  });

  it('ISBN-10: a candidate may end in X', () => {
    // 080442957X typed with its last character wrong.
    expect(typoCandidates('0804429578')).toContain('9780804429573');
  });

  it('never leaves Bookland (978/979) for an ISBN-13', () => {
    for (const c of typoCandidates('9782708701231')) expect(c.startsWith('978') || c.startsWith('979')).toBe(true);
  });
});
