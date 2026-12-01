import { City } from '../generated/prisma/enums.js';
import { CITIES, CONDITIONS, hasFilter, PRICE_MAX, RAYONS, readSearchFilters, SEARCH_SORTS, STORE_FACET_LIMIT, STORE_MAX_LENGTH } from './search-filters.js';

describe('search filters', () => {
  it('match the ones the web builds its addresses from (packages/shared)', async () => {
    // A variable specifier: the API's build never compiles packages/shared.
    const shared = '@binah/shared';
    const { SEARCH_FILTERS } = (await import(shared)) as { SEARCH_FILTERS: Record<string, unknown> };
    expect({ rayons: RAYONS, conditions: CONDITIONS, cities: CITIES, sorts: SEARCH_SORTS, priceMax: PRICE_MAX, storeMaxLength: STORE_MAX_LENGTH, storeFacetLimit: STORE_FACET_LIMIT }).toEqual(SEARCH_FILTERS);
  }, 20_000);

  it('the seven launch cities, Douala first, each value of the City enum once', () => {
    expect(CITIES).toEqual(['DOUALA', 'YAOUNDE', 'KRIBI', 'LIMBE', 'BUEA', 'BAFANG', 'BAFOUSSAM']);
    expect([...CITIES].sort()).toEqual(Object.values(City).sort());
    for (const city of CITIES) expect(readSearchFilters({ city })).toMatchObject({ ok: true, filters: { city } });
  });

  it('reads every filter, repeated conditions once each; relevance by default', () => {
    const read = readSearchFilters({
      rayon: 'SCOLAIRE',
      condition: ['VERY_GOOD', 'GOOD', 'GOOD'],
      priceMin: '0',
      priceMax: '3000',
      language: 'en',
      city: 'DOUALA',
      store: 'page-237',
    });
    expect(read).toEqual({
      ok: true,
      sort: 'relevance',
      filters: { rayon: 'SCOLAIRE', conditions: ['VERY_GOOD', 'GOOD'], priceMin: 0, priceMax: 3000, language: 'en', city: 'DOUALA', store: 'page-237' },
    });
    expect(readSearchFilters({ condition: 'NEW', sort: 'price-desc' })).toMatchObject({ ok: true, sort: 'price-desc', filters: { conditions: ['NEW'] } });
  });

  it('refuses an unknown value, a wrong shape or an out-of-bounds price, in French', () => {
    for (const raw of [
      { condition: 'MINT' },
      { condition: ['NEW', 'MINT'] },
      { condition: [{ in: 'NEW' }] },
      { rayon: 'POESIE' },
      { rayon: ['ROMANS', 'SCOLAIRE'] },
      { city: 'Yaoundé' },
      { city: 'GAROUA' },
      { city: 'kribi' },
      { sort: 'price' },
      { priceMin: '-1' },
      { priceMax: '1.5' },
      { priceMax: '1e4' },
      { priceMax: String(PRICE_MAX + 1) },
      { language: 'fra' },
      { language: 'FR' },
      { store: "x' OR 1=1" },
      { store: 'a'.repeat(STORE_MAX_LENGTH + 1) },
      { store: { slug: 'page-237' } },
    ]) {
      const read = readSearchFilters(raw);
      expect(read.ok, JSON.stringify(raw)).toBe(false);
      if (!read.ok) expect(read.message).toMatch(/filtre/);
    }
    expect(readSearchFilters({ priceMin: '5000', priceMax: '1000' })).toEqual({ ok: false, message: expect.stringMatching(/prix minimum/) });
 
    // A price given twice says so, not that the filter does not exist (review 06-02, P3-9).
    for (const raw of [{ priceMin: ['1000', '2000'] }, { priceMax: ['3000', '3000'] }]) {
      expect(readSearchFilters(raw), JSON.stringify(raw)).toEqual({ ok: false, message: expect.stringMatching(/une seule fois/) });
    }
  });

  it('a sort alone is not a filter', () => {
    const none = readSearchFilters({ sort: 'newest' });
    expect(none.ok && hasFilter(none.filters)).toBe(false);
    const priced = readSearchFilters({ priceMin: '0' });
    expect(priced.ok && hasFilter(priced.filters)).toBe(true);
    const ticked = readSearchFilters({ condition: 'NEW' });
    expect(ticked.ok && hasFilter(ticked.filters)).toBe(true);
  });
});
