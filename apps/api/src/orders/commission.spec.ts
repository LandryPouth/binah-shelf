import { orderCommissionXaf, sellerPayoutXaf } from './commission.js';

const CASES: Array<{ booksXaf: number; deliveryFeeXaf: number; commissionRateBps: number }> = [
  { booksXaf: 11_800, deliveryFeeXaf: 2_000, commissionRateBps: 1_000 },
  { booksXaf: 0, deliveryFeeXaf: 0, commissionRateBps: 1_000 },
  { booksXaf: 4_995, deliveryFeeXaf: 0, commissionRateBps: 1_000 },
  { booksXaf: 4_994, deliveryFeeXaf: 500, commissionRateBps: 1_000 },
  { booksXaf: 12_345, deliveryFeeXaf: 1_500, commissionRateBps: 750 },
  { booksXaf: 9_999, deliveryFeeXaf: 0, commissionRateBps: 0 },
  { booksXaf: 9_999, deliveryFeeXaf: 0, commissionRateBps: 10_000 },
];

describe('commission in the API (story 07-07)', () => {
  it('11 800 F at 1 000 bps gives 1 180 F; with a 2 000 F fee the shop gets 12 620 F', () => {
    expect(orderCommissionXaf(11_800, 1_000)).toBe(1_180);
    expect(sellerPayoutXaf({ booksXaf: 11_800, deliveryFeeXaf: 2_000, commissionRateBps: 1_000 })).toBe(12_620);
  });

  it('rounds half up: 4 995 F at 10 % is 500 F, 4 994 F is 499 F', () => {
    expect(orderCommissionXaf(4_995, 1_000)).toBe(500);
    expect(orderCommissionXaf(4_994, 1_000)).toBe(499);
  });

  it('refuses a fractional or negative amount and a rate outside 0–10 000', () => {
    expect(() => orderCommissionXaf(-1, 1_000)).toThrow(RangeError);
    expect(() => orderCommissionXaf(10.5, 1_000)).toThrow(RangeError);
    expect(() => orderCommissionXaf(100, 10_001)).toThrow(RangeError);
    expect(() => orderCommissionXaf(100, -1)).toThrow(RangeError);
  });

  it('gives the same amounts as packages/shared on every case', async () => {
    // A variable specifier: the API's build never compiles packages/shared.
    const specifier = '@binah/shared';
    const shared = (await import(specifier)) as {
      orderCommissionXaf: typeof orderCommissionXaf;
      sellerPayoutXaf: typeof sellerPayoutXaf;
    };
    for (const order of CASES) {
      expect(orderCommissionXaf(order.booksXaf, order.commissionRateBps)).toBe(shared.orderCommissionXaf(order.booksXaf, order.commissionRateBps));
      expect(sellerPayoutXaf(order)).toBe(shared.sellerPayoutXaf(order));
    }
  }, 20_000);
});
