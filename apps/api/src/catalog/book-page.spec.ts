import { editionOfThePage, offerSummary, type PageOffer } from './book-page.js';

const offer = (storeId: string, priceXaf: number, editionId = 'e1'): PageOffer => ({ storeId, priceXaf, editionId });

describe('offerSummary (« N boutiques · dès X F »)', () => {
  it('counts shops, not copies, and names the lowest price', () => {
    const offers = [offer('a', 7800), offer('b', 3800), offer('c', 4500), offer('c', 4000)];
    expect(offerSummary(offers)).toEqual({ shopsCount: 3, minPriceXaf: 3800 });
  });

  it('no offer: no shop, no price', () => {
    expect(offerSummary([])).toEqual({ shopsCount: 0, minPriceXaf: null });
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
