import { editionOfThePage, languageOfThePage, offerSummary, type PageOffer } from './book-page.js';

const offer = (storeId: string, priceXaf: number, editionId = 'e1'): PageOffer => ({ storeId, priceXaf, editionId });

describe('offerSummary (« N boutiques · min – max »)', () => {
  it('counts shops, not copies, and names the lowest price', () => {
    const offers = [offer('a', 7800), offer('b', 3800), offer('c', 4500), offer('c', 4000)];
    expect(offerSummary(offers)).toEqual({ shopsCount: 3, minPriceXaf: 3800, maxPriceXaf: 7800 });
  });

  it('no offer: no shop, no price', () => {
    expect(offerSummary([])).toEqual({ shopsCount: 0, minPriceXaf: null, maxPriceXaf: null });
  });

  it('one offer: the range is that one price', () => {
    expect(offerSummary([offer('a', 6500)])).toEqual({ shopsCount: 1, minPriceXaf: 6500, maxPriceXaf: 6500 });
  });

  it('two shops at the same price: two shops, the range is that one price', () => {
    expect(offerSummary([offer('a', 6500), offer('b', 6500)])).toEqual({ shopsCount: 2, minPriceXaf: 6500, maxPriceXaf: 6500 });
  });

  it('two copies of one shop at different prices: one shop, the range spans both', () => {
    expect(offerSummary([offer('a', 4000), offer('a', 6000)])).toEqual({ shopsCount: 1, minPriceXaf: 4000, maxPriceXaf: 6000 });
  });
});

describe('editionOfThePage', () => {
  it('offers of two editions: no details, each offer labelled', () => {
    expect(editionOfThePage([offer('a', 1, 'e1'), offer('b', 2, 'e2')], ['e1', 'e2'])).toEqual({ labelled: true });
  });

  it("every offer of one edition: that edition's details, no label, even when the work has several", () => {
    expect(editionOfThePage([offer('a', 1, 'e2'), offer('b', 2, 'e2')], ['e1', 'e2'])).toEqual({ shown: 'e2', labelled: false });
  });

  it("no offer: the work's only edition, or none when it has several", () => {
    expect(editionOfThePage([], ['e1'])).toEqual({ shown: 'e1', labelled: false });
    expect(editionOfThePage([], ['e1', 'e2'])).toEqual({ shown: undefined, labelled: false });
  });
});

describe('languageOfThePage (story 15-11)', () => {
  it('the language of every offer; null when they differ or one has none', () => {
    expect(languageOfThePage([{ language: 'en' }, { language: 'en' }], 'fr')).toBe('en');
    expect(languageOfThePage([{ language: 'en' }, { language: 'fr' }], 'fr')).toBeNull();
    expect(languageOfThePage([{ language: 'fr' }, { language: null }], 'fr')).toBeNull();
    expect(languageOfThePage([{ language: null }], 'fr')).toBeNull();
  });

  it('no offer: the shown printing’s', () => {
    expect(languageOfThePage([], 'en')).toBe('en');
    expect(languageOfThePage([], null)).toBeNull();
  });
});
