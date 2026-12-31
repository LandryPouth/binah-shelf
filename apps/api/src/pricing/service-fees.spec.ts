import { exampleOf, refundedFees, serviceFees, shopRateBps, shopShareXaf } from './service-fees.js';

/*
 * The tables of story 08-03's spec (« Numbers »): commission + provider in %, the reader's share in %,
 * amounts in whole CFA francs.
 */
const rates = (commission: number, provider: number, share: number) => ({ commissionRateBps: commission * 100, providerFeeBps: provider * 100, buyerShareBps: share * 100 });

// name, books, delivery, commission, provider, share, total fee, reader's fee, shop's fee, reader pays, shop receives
const NUMBERS: [string, number, number, number, number, number, number, number, number, number, number][] = [
  ['N1', 13_000, 1_000, 10, 3, 100, 1_690, 1_690, 0, 15_690, 14_000],
  ['N2', 13_000, 1_000, 10, 3, 50, 1_690, 845, 845, 14_845, 13_155],
  ['N3', 13_000, 1_000, 10, 3, 0, 1_690, 0, 1_690, 14_000, 12_310],
  ['N4', 13_005, 1_000, 10, 3, 50, 1_691, 846, 845, 14_851, 13_160],
  ['N5', 100, 0, 10, 3, 50, 13, 7, 6, 107, 94],
  ['N6', 315, 0, 10, 3, 100, 41, 41, 0, 356, 315],
  ['N7', 500, 2_000, 10, 3, 100, 65, 65, 0, 2_565, 2_500],
  ['N8', 13_000, 1_000, 10, 0, 100, 1_300, 1_300, 0, 15_300, 14_000],
  ['N9', 13_000, 1_000, 0, 0, 100, 0, 0, 0, 14_000, 14_000],
  ['N10', 0, 1_000, 10, 3, 100, 0, 0, 0, 1_000, 1_000],
  ['N11', 100_000_000, 50_000, 30, 15, 100, 45_000_000, 45_000_000, 0, 145_050_000, 100_050_000],
];

describe('serviceFees and shopShareXaf (story 08-03, rule A1)', () => {
  it.each(NUMBERS)('%s: %i F of books, %i F of delivery', (_, booksXaf, deliveryFeeXaf, commission, provider, share, total, buyer, shop, pays, receives) => {
    const fees = serviceFees({ booksXaf, rates: rates(commission, provider, share) });
    expect(fees).toEqual({ buyerFeeXaf: buyer, shopFeeXaf: shop });
    expect(fees.buyerFeeXaf + fees.shopFeeXaf).toBe(total);
    const reader = booksXaf + deliveryFeeXaf + fees.buyerFeeXaf;
    const toShop = shopShareXaf({ booksXaf, deliveryFeeXaf, shopFeeXaf: fees.shopFeeXaf });
    expect(reader).toBe(pays);
    expect(toShop).toBe(receives);
    expect(reader - toShop).toBe(total);
  });

  // Orders placed before the story (the migration's backfill): the commission on the shop, nothing on the reader.
  it.each([
    [11_800, 2_000, 1_180, 12_620],
    [4_995, 0, 500, 4_495],
    [4_994, 500, 499, 4_995],
  ])('an order of before the story: %i F of books and %i F of delivery', (booksXaf, deliveryFeeXaf, shop, receives) => {
    const fees = serviceFees({ booksXaf, rates: rates(10, 0, 0) });
    expect(fees).toEqual({ buyerFeeXaf: 0, shopFeeXaf: shop });
    expect(shopShareXaf({ booksXaf, deliveryFeeXaf, shopFeeXaf: fees.shopFeeXaf })).toBe(receives);
  });

  it('stays exact where a floating-point product would not', () => {
    // 2 147 483 647 F, the largest amount a column holds, at 45 %: 966 367 641.15.
    expect(serviceFees({ booksXaf: 2_147_483_647, rates: rates(30, 15, 100) })).toEqual({ buyerFeeXaf: 966_367_641, shopFeeXaf: 0 });
  });

  it.each([
    [{ booksXaf: -1, rates: rates(10, 3, 100) }],
    [{ booksXaf: 1.5, rates: rates(10, 3, 100) }],
    [{ booksXaf: Number.NaN, rates: rates(10, 3, 100) }],
    [{ booksXaf: 100, rates: { commissionRateBps: -1, providerFeeBps: 0, buyerShareBps: 10_000 } }],
    [{ booksXaf: 100, rates: { commissionRateBps: 0, providerFeeBps: 0.5, buyerShareBps: 10_000 } }],
    [{ booksXaf: 100, rates: { commissionRateBps: 0, providerFeeBps: 0, buyerShareBps: 10_001 } }],
  ])('refuses what is not a whole amount or a rate (%j)', (input) => {
    expect(() => serviceFees(input)).toThrow(RangeError);
  });
});

describe('refundedFees (stories 08-04, 08-07)', () => {
  const orderOf = (booksXaf: number, commission: number, provider: number, share: number) => ({ booksXaf, ...serviceFees({ booksXaf, rates: rates(commission, provider, share) }) });

  it('R1 and R2: 4 000 F of the 13 000 F refunded', () => {
    expect(refundedFees(orderOf(13_000, 10, 3, 100), 0, 4_000)).toEqual({ buyerFeeXaf: 520, shopFeeXaf: 0 });
    expect(refundedFees(orderOf(13_000, 10, 3, 50), 0, 4_000)).toEqual({ buyerFeeXaf: 260, shopFeeXaf: 260 });
  });

  it('R3: three books of 105 F, one at a time', () => {
    const order = orderOf(315, 10, 3, 100);
    expect([0, 105, 210].map((before) => refundedFees(order, before, 105))).toEqual([
      { buyerFeeXaf: 14, shopFeeXaf: 0 },
      { buyerFeeXaf: 13, shopFeeXaf: 0 },
      { buyerFeeXaf: 14, shopFeeXaf: 0 },
    ]);
  });

  it('R4: the same, the reader having paid half', () => {
    const order = orderOf(315, 10, 3, 50);
    expect(order).toEqual({ booksXaf: 315, buyerFeeXaf: 21, shopFeeXaf: 20 });
    expect([0, 105, 210].map((before) => refundedFees(order, before, 105))).toEqual([
      { buyerFeeXaf: 7, shopFeeXaf: 7 },
      { buyerFeeXaf: 7, shopFeeXaf: 6 },
      { buyerFeeXaf: 7, shopFeeXaf: 7 },
    ]);
  });

  it('an order of 0 F of books gives nothing back', () => {
    expect(refundedFees({ booksXaf: 0, buyerFeeXaf: 0, shopFeeXaf: 0 }, 0, 0)).toEqual({ buyerFeeXaf: 0, shopFeeXaf: 0 });
  });

  it('for any split of the books, no part is negative and the parts sum to the stored fees', () => {
    // A fixed seed: the same 500 splits each run.
    let seed = 803;
    const random = (max: number) => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % (max + 1);
    };
    for (let round = 0; round < 500; round++) {
      const booksXaf = random(round % 2 ? 300 : 100_000_000);
      const order = { booksXaf, ...serviceFees({ booksXaf, rates: rates(random(30), random(15), random(100)) }) };
      const sum = { buyerFeeXaf: 0, shopFeeXaf: 0 };
      let before = 0;
      while (before < booksXaf) {
        const now = Math.min(booksXaf - before, 1 + random(Math.ceil(booksXaf / 3)));
        const part = refundedFees(order, before, now);
        expect(part.buyerFeeXaf).toBeGreaterThanOrEqual(0);
        expect(part.shopFeeXaf).toBeGreaterThanOrEqual(0);
        sum.buyerFeeXaf += part.buyerFeeXaf;
        sum.shopFeeXaf += part.shopFeeXaf;
        before += now;
      }
      expect(sum).toEqual({ buyerFeeXaf: order.buyerFeeXaf, shopFeeXaf: order.shopFeeXaf });
    }
  });

  it('refuses more books than the order has, or a negative amount', () => {
    const order = orderOf(315, 10, 3, 100);
    expect(() => refundedFees(order, 300, 16)).toThrow(RangeError);
    expect(() => refundedFees(order, -1, 1)).toThrow(RangeError);
    expect(() => refundedFees(order, 0, 0.5)).toThrow(RangeError);
  });
});

describe('the shop’s rate and the guichet’s example (story 08-12)', () => {
  const of = (commissionRateBps: number, providerFeeBps: number, buyerShareBps: number) => ({ commissionRateBps, providerFeeBps, buyerShareBps });

  it.each<[number, number, number, number, number, number, number, number]>([
    [1000, 300, 10_000, 11_300, 10_000, 1000, 300, 0],
    [1000, 300, 5000, 10_650, 9350, 1000, 300, 650],
    [800, 300, 5000, 10_550, 9450, 800, 300, 550],
    [1000, 0, 10_000, 11_000, 10_000, 1000, 0, 0],
  ])('%i + %i bps, the reader’s share %i: the spec’s table', (commission, provider, share, readerPaysXaf, shopReceivesXaf, commissionXaf, providerFeeXaf, shop) => {
    expect(exampleOf(10_000, of(commission, provider, share))).toEqual({ booksXaf: 10_000, readerPaysXaf, shopReceivesXaf, commissionXaf, providerFeeXaf });
    expect(shopRateBps(of(commission, provider, share))).toBe(shop);
  });

  it('is 0 only when the shop pays nothing: the reader pays all, or there is no fee', () => {
    for (let commission = 0; commission <= 3000; commission += 50)
      for (const provider of [0, 10, 1500])
        for (let share = 0; share <= 10_000; share += 500)
          expect(shopRateBps(of(commission, provider, share)) === 0).toBe(share === 10_000 || commission + provider === 0);
  });

  it('rounds half up', () => {
    expect(shopRateBps(of(1000, 10, 9500))).toBe(51);
  });
});
