import { describe, expect, it } from 'vitest';
import { COMMISSION_RATE_PERCENT, commissionXaf, formatXaf, orderCommissionXaf, sellerPayoutXaf, xafDigits } from './money.ts';

const NNBSP = '\u202F';

describe('formatXaf', () => {
  it('groups thousands with a narrow no-break space and ends with F', () => {
    expect(formatXaf(7500)).toBe(`7${NNBSP}500${NNBSP}F`);
  });

  it('keeps small amounts ungrouped', () => {
    expect(formatXaf(0)).toBe(`0${NNBSP}F`);
    expect(formatXaf(950)).toBe(`950${NNBSP}F`);
  });

  it('groups millions', () => {
    expect(formatXaf(1250000)).toBe(`1${NNBSP}250${NNBSP}000${NNBSP}F`);
  });

  it('formats a negative amount with a leading minus sign', () => {
    expect(formatXaf(-2500)).toBe(`-2${NNBSP}500${NNBSP}F`);
  });

  it('refuses a non-integer amount (XAF has no decimals)', () => {
    expect(() => formatXaf(7500.5)).toThrow(RangeError);
    expect(() => formatXaf(Number.NaN)).toThrow(RangeError);
  });
});

describe('xafDigits', () => {
  it('groups the amount like formatXaf, without the unit', () => {
    expect(xafDigits(2000)).toBe('2\u202F000');
    expect(xafDigits(950)).toBe('950');
    expect(xafDigits(1250000)).toBe('1\u202F250\u202F000');
    expect(() => xafDigits(1.5)).toThrow(RangeError);
  });
});

describe('commissionXaf (rule A1)', () => {
  it('takes 10 % at launch: 7 500 F gives 750 F', () => {
    expect(COMMISSION_RATE_PERCENT).toBe(10);
    expect(commissionXaf(7500)).toBe(750);
  });

  it('follows another rate and rounds to whole francs', () => {
    expect(commissionXaf(7500, 5)).toBe(375);
    expect(commissionXaf(2550, 7)).toBe(179);
  });
});

describe('orderCommissionXaf and sellerPayoutXaf (story 07-07, rule A2: the rate copied on the order)', () => {
  it('takes the order\'s rate in basis points: 11 800 F at 1 000 bps gives 1 180 F, the shop gets 12 620 F with a 2 000 F fee', () => {
    expect(orderCommissionXaf(11_800, 1000)).toBe(1180);
    expect(sellerPayoutXaf({ booksXaf: 11_800, deliveryFeeXaf: 2000, commissionRateBps: 1000 })).toBe(12_620);
  });

  it('rounds half up to whole francs, with integers only (no float drift)', () => {
    // 2 550 × 7 % = 178.5 → 179; 5 × 1 000 bps = 0.5 → 1; 4 × 1 000 bps = 0.4 → 0.
    expect(orderCommissionXaf(2550, 700)).toBe(179);
    expect(orderCommissionXaf(5, 1000)).toBe(1);
    expect(orderCommissionXaf(4, 1000)).toBe(0);
    // 0.1 + 0.2 style drift: 1 005 × 50 bps = 5.025 → 5.
    expect(orderCommissionXaf(1005, 50)).toBe(5);
    expect(orderCommissionXaf(0, 1000)).toBe(0);
    expect(orderCommissionXaf(11_800, 0)).toBe(0);
    expect(orderCommissionXaf(11_800, 10_000)).toBe(11_800);
  });

  it('refuses what an order cannot hold: a fraction, a negative amount, a rate outside 0–10 000', () => {
    expect(() => orderCommissionXaf(1.5, 1000)).toThrow(RangeError);
    expect(() => orderCommissionXaf(-1, 1000)).toThrow(RangeError);
    expect(() => orderCommissionXaf(100, 10_001)).toThrow(RangeError);
    expect(() => orderCommissionXaf(100, -1)).toThrow(RangeError);
    expect(() => orderCommissionXaf(100, 12.5)).toThrow(RangeError);
  });
});
