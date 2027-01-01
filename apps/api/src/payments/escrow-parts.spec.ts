import { escrowParts } from './escrow-parts.js';

/*
 * Story 08-13: who gets what of the money held. The database checks neither the share between the
 * shop and our revenue nor that all of it is released (08-04): the numbers here are written by hand,
 * from 08-04's table (L5 to L13), never taken from the code under test.
 */
const N1 = { booksXaf: 13_000, deliveryFeeXaf: 1_000, buyerFeeXaf: 1_690, shopFeeXaf: 0 };
const N2 = { booksXaf: 13_000, deliveryFeeXaf: 1_000, buyerFeeXaf: 845, shopFeeXaf: 845 };

describe('the parts of an escrow (story 08-13)', () => {
  it.each([
    ['L5: N1, the reader pays the whole fee', N1, 0, { shopXaf: 14_000, revenueXaf: 1_690 }, 15_690],
    ['L6: N2, the fee shared', N2, 0, { shopXaf: 13_155, revenueXaf: 1_690 }, 14_845],
    ['L7: an order of before 08-03, 10 % on the shop', { booksXaf: 13_000, deliveryFeeXaf: 1_000, buyerFeeXaf: 0, shopFeeXaf: 1_300 }, 0, { shopXaf: 12_700, revenueXaf: 1_300 }, 14_000],
    ['L8: at 0 %', { booksXaf: 13_000, deliveryFeeXaf: 1_000, buyerFeeXaf: 0, shopFeeXaf: 0 }, 0, { shopXaf: 14_000, revenueXaf: 0 }, 14_000],
    ['L11: N1 after 4 000 F refunded (with its 520 F of fee)', N1, 4_000, { shopXaf: 10_000, revenueXaf: 1_170 }, 11_170],
    ['L13: N2 after 4 000 F refunded (260 + 260 F of fee)', N2, 4_000, { shopXaf: 9_415, revenueXaf: 1_170 }, 10_585],
    ['every book refunded: the shop keeps the delivery, no revenue', N2, 13_000, { shopXaf: 1_000, revenueXaf: 0 }, 1_000],
  ])('%s', (_, order, refunded, expected, held) => {
    const parts = escrowParts(order, refunded);
    expect(parts).toEqual(expected);
    expect(parts.shopXaf + parts.revenueXaf).toBe(held);
  });

  it('500 orders and refunds: what is refunded plus the two parts is what the reader paid, to the franc', () => {
    let seed = 813;
    const random = (max: number) => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % (max + 1);
    };
    // Half up in integers, written here: nothing of the code under test.
    const halfUp = (amount: number, num: number, den: number) => Math.floor((2 * amount * num + den) / (2 * den));
    for (let i = 0; i < 500; i++) {
      const booksXaf = 1 + random(200_000);
      const total = halfUp(booksXaf, random(1_800), 10_000);
      const buyerFeeXaf = halfUp(total, random(10_000), 10_000);
      const order = { booksXaf, deliveryFeeXaf: random(5_000), buyerFeeXaf, shopFeeXaf: total - buyerFeeXaf };
      const refunded = i % 10 === 0 ? 0 : random(booksXaf);
      const buyerBack = halfUp(order.buyerFeeXaf, refunded, booksXaf);
      const shopFeeBack = halfUp(order.shopFeeXaf, refunded, booksXaf);
      const parts = escrowParts(order, refunded);
      const paid = order.booksXaf + order.deliveryFeeXaf + order.buyerFeeXaf;
      expect({ order, refunded, ...parts }).toEqual({
        order,
        refunded,
        shopXaf: booksXaf - refunded + order.deliveryFeeXaf - (order.shopFeeXaf - shopFeeBack),
        revenueXaf: order.buyerFeeXaf - buyerBack + order.shopFeeXaf - shopFeeBack,
      });
      expect(refunded + buyerBack + parts.shopXaf + parts.revenueXaf).toBe(paid);
    }
  });

  it('a refund above the books is refused, never shared out', () => {
    expect(() => escrowParts(N1, 13_001)).toThrow(RangeError);
  });
});
