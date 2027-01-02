import { handoverCounts, type HandoverFacts } from './handover-rule.js';

const ITEMS = [
  { id: 'a', quantity: 1, unitPriceXaf: 4_000 },
  { id: 'b', quantity: 2, unitPriceXaf: 3_000 },
];
const facts = (over: Partial<HandoverFacts> = {}): HandoverFacts => ({
  booksXaf: 10_000,
  items: ITEMS,
  verdicts: [],
  selfDealt: false,
  pairTaken: false,
  ...over,
});
const BOTH = { forReader: true, forShop: true };
const NOBODY = { forReader: false, forShop: false };

describe('which handed-over order counts, and for whom (story 18-01)', () => {
  it('counts for both parties', () => {
    expect(handoverCounts(facts())).toEqual(BOTH);
  });

  it('counts nothing for a self-dealt order, nor for a pair already counted', () => {
    expect(handoverCounts(facts({ selfDealt: true }))).toEqual(NOBODY);
    expect(handoverCounts(facts({ pairTaken: true }))).toEqual(NOBODY);
  });

  it('asks for 1 000 F of books', () => {
    const one = (unitPriceXaf: number) => facts({ booksXaf: unitPriceXaf, items: [{ id: 'a', quantity: 1, unitPriceXaf }] });
    expect(handoverCounts(one(1_000))).toEqual(BOTH);
    expect(handoverCounts(one(999))).toEqual(NOBODY);
  });

  it('asks for 1 000 F of books kept, after the lines refunded', () => {
    const refund = { outcome: 'REFUND_ITEMS', refundItemIds: ['a'], decidedAgainst: null } as const;
    // 10 000 ordered, 9 500 refunded: 500 kept.
    expect(handoverCounts(facts({ items: [{ id: 'a', quantity: 1, unitPriceXaf: 9_500 }, { id: 'b', quantity: 1, unitPriceXaf: 500 }], verdicts: [refund] }))).toEqual(NOBODY);
    expect(handoverCounts(facts({ verdicts: [refund] }))).toEqual(BOTH);
    // The same line named by two disputes is refunded once.
    expect(handoverCounts(facts({ booksXaf: 10_000, verdicts: [refund, refund, refund] }))).toEqual(BOTH);
  });

  it('counts for nobody an order refunded in full, whoever settled it', () => {
    expect(handoverCounts(facts({ verdicts: [{ outcome: 'REFUND_ALL', refundItemIds: ['a', 'b'], decidedAgainst: null }] }))).toEqual(NOBODY);
    // Line by line, across two disputes.
    expect(
      handoverCounts(
        facts({
          // A discount would leave books on the total: the lines decide.
          booksXaf: 20_000,
          verdicts: [
            { outcome: 'REFUND_ITEMS', refundItemIds: ['a'], decidedAgainst: null },
            { outcome: 'REFUND_ITEMS', refundItemIds: ['b'], decidedAgainst: null },
          ],
        }),
      ),
    ).toEqual(NOBODY);
  });

  it('takes the point from the side a dispute was decided against, and only from it', () => {
    expect(handoverCounts(facts({ verdicts: [{ outcome: 'REFUND_ITEMS', refundItemIds: ['a'], decidedAgainst: 'SHOP' }] }))).toEqual({ forReader: true, forShop: false });
    expect(handoverCounts(facts({ verdicts: [{ outcome: 'NO_REFUND', refundItemIds: [], decidedAgainst: 'READER' }] }))).toEqual({ forReader: false, forShop: true });
    expect(handoverCounts(facts({ verdicts: [{ outcome: 'NO_REFUND', refundItemIds: [], decidedAgainst: 'NONE' }] }))).toEqual(BOTH);
  });

  it('keeps a dispute the parties settled themselves as no fault', () => {
    expect(handoverCounts(facts({ verdicts: [{ outcome: 'NO_REFUND', refundItemIds: [], decidedAgainst: null }] }))).toEqual(BOTH);
  });
});
