import { chosenCopy, OTHER_COPIES_MAX, type PageCopy, whatThePageMayShow } from './book-page.js';

let next = 0;
function copy(over: Partial<PageCopy> & Pick<PageCopy, 'storeId'>): PageCopy {
  next += 1;
  return {
    id: `00000000-0000-4000-8000-${String(next).padStart(12, '0')}`,
    priceXaf: 5000,
    quantity: 1,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    ...over,
  };
}

describe('whatThePageMayShow (rule P5)', () => {
  it('two or more in stock shows no other shop', () => {
    const shown = copy({ storeId: 'a', quantity: 3 });
    const others = [copy({ storeId: 'b' }), copy({ storeId: 'c', quantity: 4 })];
    for (const quantity of [2, 3, 40]) {
      const page = whatThePageMayShow({ ...shown, quantity }, others);
      expect(page).toEqual({ lastCopy: false });
      expect(page).not.toHaveProperty('otherShopsCount');
      expect(page).not.toHaveProperty('otherCopies');
    }
  });

  it('last copy counts other shops only', () => {
    const shown = copy({ storeId: 'a', quantity: 1 });
    const others = [
      copy({ storeId: 'b' }),
      copy({ storeId: 'b', quantity: 2 }), // the same other shop twice: one shop
      copy({ storeId: 'c' }),
      copy({ storeId: 'd', quantity: 0 }), // sold out there: does not have it
    ];
    expect(whatThePageMayShow(shown, others)).toEqual({ lastCopy: true, otherShopsCount: 2 });
  });

  it('last copy with no other shop counts zero', () => {
    expect(whatThePageMayShow(copy({ storeId: 'a', quantity: 1 }), [])).toEqual({ lastCopy: true, otherShopsCount: 0 });
  });

  it('sold out lists the in-stock copies of other shops, cheapest first', () => {
    const shown = copy({ storeId: 'a', quantity: 0 });
    const dear = copy({ storeId: 'b', priceXaf: 7800 });
    const cheap = copy({ storeId: 'c', priceXaf: 3800 });
    const middleOld = copy({ storeId: 'd', priceXaf: 4500, createdAt: new Date('2025-06-01') });
    const middleNew = copy({ storeId: 'e', priceXaf: 4500, createdAt: new Date('2026-06-01') });
    const sameShopSoldOut = copy({ storeId: 'a', priceXaf: 1000, quantity: 0 });
    const soldOutElsewhere = copy({ storeId: 'f', priceXaf: 1000, quantity: 0 });
    const page = whatThePageMayShow(shown, [dear, sameShopSoldOut, middleNew, cheap, soldOutElsewhere, middleOld]);
    expect(page.lastCopy).toBe(false);
    expect(page).not.toHaveProperty('otherShopsCount');
    expect(page.otherCopies?.map((c) => c.id)).toEqual([cheap.id, middleOld.id, middleNew.id, dear.id]);
  });

  it(`sold out lists at most ${OTHER_COPIES_MAX} copies`, () => {
    const others = Array.from({ length: 8 }, (_, i) => copy({ storeId: `s${i}`, priceXaf: 1000 + i }));
    const page = whatThePageMayShow(copy({ storeId: 'a', quantity: 0 }), others);
    expect(page.otherCopies).toHaveLength(OTHER_COPIES_MAX);
    expect(page.otherCopies?.[0]?.priceXaf).toBe(1000);
  });

  it('the shop still has another copy: no last copy, no other shop (P5 is per shop)', () => {
    const shown = copy({ storeId: 'a', quantity: 1 });
    const sameShop = copy({ storeId: 'a', quantity: 4 });
    const page = whatThePageMayShow(shown, [shown, sameShop, copy({ storeId: 'b' })]);
    expect(page).toEqual({ lastCopy: false });
  });

  it('two copies at one each in the same shop: not the last copy', () => {
    const shown = copy({ storeId: 'a', quantity: 1 });
    expect(whatThePageMayShow(shown, [copy({ storeId: 'a', quantity: 1 }), copy({ storeId: 'b' })])).toEqual({ lastCopy: false });
  });

  it('this copy sold out, its shop has another: that copy, the cheapest, and no other shop', () => {
    const shown = copy({ storeId: 'a', quantity: 0 });
    const dear = copy({ storeId: 'a', quantity: 3, priceXaf: 9000 });
    const cheap = copy({ storeId: 'a', quantity: 1, priceXaf: 6000 });
    const page = whatThePageMayShow(shown, [shown, dear, cheap, copy({ storeId: 'b', priceXaf: 100 })]);
    expect(page).toEqual({ lastCopy: false, sameShopCopy: cheap });
  });

  it('sold out with none left anywhere lists nothing', () => {
    const page = whatThePageMayShow(copy({ storeId: 'a', quantity: 0 }), [copy({ storeId: 'b', quantity: 0 })]);
    expect(page).toEqual({ lastCopy: false, otherCopies: [] });
  });
});

describe('chosenCopy', () => {
  const dearOld = copy({ storeId: 'a', priceXaf: 9000, createdAt: new Date('2025-01-01') });
  const cheapNew = copy({ storeId: 'b', priceXaf: 4000, createdAt: new Date('2026-03-01') });
  const cheapOld = copy({ storeId: 'c', priceXaf: 4000, createdAt: new Date('2026-02-01') });
  const soldOutCheapest = copy({ storeId: 'd', priceXaf: 1000, quantity: 0 });
  const copies = [dearOld, cheapNew, soldOutCheapest, cheapOld];

  it('the requested copy when it is one of the book', () => {
    expect(chosenCopy(copies, dearOld.id)).toBe(dearOld);
    expect(chosenCopy(copies, soldOutCheapest.id)).toBe(soldOutCheapest);
  });

  it('without a request, or with a foreign one, the cheapest in stock, then the oldest', () => {
    expect(chosenCopy(copies, undefined)).toBe(cheapOld);
    expect(chosenCopy(copies, '00000000-0000-4000-8000-999999999999')).toBe(cheapOld);
  });

  it('none in stock: the most recently sold out', () => {
    const early = copy({ storeId: 'a', quantity: 0, updatedAt: new Date('2026-01-01') });
    const late = copy({ storeId: 'b', quantity: 0, updatedAt: new Date('2026-05-01') });
    expect(chosenCopy([early, late], undefined)).toBe(late);
  });

  it('no copy at all: null', () => {
    expect(chosenCopy([], undefined)).toBeNull();
  });
});
