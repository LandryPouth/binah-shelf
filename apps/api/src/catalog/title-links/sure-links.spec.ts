import { isbnHyphenations, openLibraryLanguage, openLibrarySureLinks, publishedTitle, wikidataSureLinks, type OpenLibraryEdition, type WikidataRow } from './sure-links.js';

/** « Une vie de boy », Julliard (fr), and its English translation « Houseboy », Heinemann. */
const BOY_FR: OpenLibraryEdition = {
  key: '/books/OL1001M',
  title: 'Une vie de boy',
  languages: [{ key: '/languages/fre' }],
  isbn_13: ['9782266261548'],
  works: [{ key: '/works/OL77W' }],
};
const HOUSEBOY: OpenLibraryEdition = {
  key: '/books/OL2002M',
  title: 'Houseboy',
  languages: [{ key: '/languages/eng' }],
  isbn_13: ['9780435907297'],
  translation_of: 'Une vie de boy',
  works: [{ key: '/works/OL77W' }],
};

const entity = (qid: string) => `http://www.wikidata.org/entity/${qid}`;
const row = (other: string, lang: string | null, title: string | null, ed = 'Q100'): WikidataRow => ({
  ed: { value: entity(ed) },
  other: { value: entity(other) },
  ...(lang ? { lang: { value: lang } } : {}),
  ...(title ? { title: { value: title } } : {}),
});

describe('sure links (story 15-05): two precise editions, each with an id, a language and a published title', () => {
  describe('Open Library', () => {
    it('1. an edition of the same work in another language, with its own key, title and ISBN: one sure link', () => {
      expect(openLibrarySureLinks(BOY_FR, [BOY_FR, HOUSEBOY], 'fr')).toEqual([
        { title: 'Houseboy', language: 'en', source: 'OPEN_LIBRARY', sourceRef: 'OL2002M' },
      ]);
    });

    it('3. nothing from an edition with no language, two languages, no title, no ISBN of its own, or the book\'s own language', () => {
      const shapes: OpenLibraryEdition[] = [
        { ...HOUSEBOY, languages: undefined },
        { ...HOUSEBOY, languages: [{ key: '/languages/eng' }, { key: '/languages/fre' }] },
        { ...HOUSEBOY, languages: [{ key: '/languages/xyz' }] },
        { ...HOUSEBOY, title: '   ' },
        { ...HOUSEBOY, title: undefined },
        { ...HOUSEBOY, isbn_13: undefined },
        { ...HOUSEBOY, isbn_13: ['9780435907298'] },
        { ...HOUSEBOY, isbn_13: ['9782266261548'] },
        { ...HOUSEBOY, key: undefined },
        { ...HOUSEBOY, key: '/works/OL77W' },
        { ...HOUSEBOY, languages: [{ key: '/languages/fre' }], title: 'Une vie de boy (poche)' },
      ];
      for (const other of shapes) expect(openLibrarySureLinks(BOY_FR, [other], 'fr')).toEqual([]);
    });

    it('3. a translation_of label alone, with no edition behind it, writes nothing', () => {
      expect(openLibrarySureLinks({ ...BOY_FR, translation_of: 'Houseboy', translated_from: [{ key: '/languages/eng' }] }, [BOY_FR], 'fr')).toEqual([]);
    });

    it('an ISBN-10 of its own counts, read as its ISBN-13', () => {
      expect(openLibrarySureLinks(BOY_FR, [{ ...HOUSEBOY, isbn_13: undefined, isbn_10: ['0435907298'] }], 'fr')).toHaveLength(1);
    });

    it('the book\'s language is the catalogue\'s; the edition\'s own only when the book has none; neither: nothing', () => {
      expect(openLibrarySureLinks(BOY_FR, [HOUSEBOY], null)).toHaveLength(1);
      expect(openLibrarySureLinks(BOY_FR, [HOUSEBOY], 'en')).toEqual([]);
      expect(openLibrarySureLinks({ ...BOY_FR, languages: undefined }, [HOUSEBOY], null)).toEqual([]);
    });

    it('at most 50 editions of a work are read', () => {
      const many = Array.from({ length: 60 }, (_, i) => ({ ...HOUSEBOY, key: `/books/OL${3000 + i}M`, title: `Houseboy ${i}` }));
      expect(openLibrarySureLinks(BOY_FR, many, 'fr')).toHaveLength(50);
    });
  });

  describe('Wikidata', () => {
    it('2. an edition item of the work with P407 and P1476: one sure link with its QID', () => {
      expect(wikidataSureLinks([row('Q200', 'en', 'The Little Prince')], 'fr')).toEqual([
        { title: 'The Little Prince', language: 'en', source: 'WIKIDATA', sourceRef: 'Q200' },
      ]);
    });

    it('3. nothing from an item with no language, no title, two languages, two titles, the book\'s language, or the edition itself', () => {
      expect(wikidataSureLinks([row('Q200', null, 'The Little Prince')], 'fr')).toEqual([]);
      expect(wikidataSureLinks([row('Q200', 'en', null)], 'fr')).toEqual([]);
      expect(wikidataSureLinks([row('Q200', 'en', 'The Little Prince'), row('Q200', 'de', 'The Little Prince')], 'fr')).toEqual([]);
      expect(wikidataSureLinks([row('Q200', 'en', 'The Little Prince'), row('Q200', 'en', 'Little Prince')], 'fr')).toEqual([]);
      expect(wikidataSureLinks([row('Q200', 'fr', 'Le Petit Prince (Folio)')], 'fr')).toEqual([]);
      expect(wikidataSureLinks([row('Q100', 'en', 'The Little Prince', 'Q100')], 'fr')).toEqual([]);
      expect(wikidataSureLinks([row('Q200', 'english', 'The Little Prince')], 'fr')).toEqual([]);
      expect(wikidataSureLinks([{ ed: { value: entity('Q100') }, other: { value: 'http://example.org/Q200' }, lang: { value: 'en' }, title: { value: 'x' } }], 'fr')).toEqual([]);
    });

    it('two English editions with two titles: two links, in the order given', () => {
      expect(wikidataSureLinks([row('Q300', 'en', 'The Stranger'), row('Q301', 'en', 'The Outsider')], 'fr').map((l) => l.title)).toEqual(['The Stranger', 'The Outsider']);
    });

    it('at most 50 items of a work', () => {
      expect(wikidataSureLinks(Array.from({ length: 70 }, (_, i) => row(`Q${500 + i}`, 'en', `T${i}`)), 'fr')).toHaveLength(50);
    });
  });

  it('a title is copied as published: trimmed, at most 200 characters, never re-cased; else none', () => {
    expect(publishedTitle('  houseBOY  ')).toBe('houseBOY');
    expect(publishedTitle('x'.repeat(200))).toBe('x'.repeat(200));
    expect(publishedTitle('x'.repeat(201))).toBeNull();
    expect(publishedTitle('')).toBeNull();
    expect(publishedTitle(42)).toBeNull();
    expect(publishedTitle('Line\nbreak')).toBeNull();
  });

  it('Open Library\'s MARC codes become ISO 639-1; one language only', () => {
    expect(openLibraryLanguage([{ key: '/languages/eng' }])).toBe('en');
    expect(openLibraryLanguage([{ key: '/languages/fre' }])).toBe('fr');
    expect(openLibraryLanguage([{ key: '/languages/ger' }])).toBe('de');
    expect(openLibraryLanguage([{ key: '/languages/eng' }, { key: '/languages/eng' }])).toBe('en');
    expect(openLibraryLanguage([])).toBeNull();
    expect(openLibraryLanguage('eng')).toBeNull();
  });

  it('an ISBN-13 is asked of Wikidata in each of its hyphenations (P212 is stored hyphenated)', () => {
    const forms = isbnHyphenations('9782070612758');
    expect(forms).toContain('978-2-07-061275-8');
    expect(forms.every((f) => f.replace(/-/g, '') === '9782070612758' && f.split('-').length === 5)).toBe(true);
    expect(new Set(forms).size).toBe(forms.length);
    expect(forms).toHaveLength(28);
  });
});
