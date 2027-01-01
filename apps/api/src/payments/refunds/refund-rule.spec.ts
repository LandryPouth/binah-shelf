import { PaymentOrderOutcome } from '../../generated/prisma/enums.js';
import { serviceFees } from '../../pricing/public/index.js';
import { escrowParts } from '../escrow-parts.js';
import { DISPUTE_CAUSE, heldRefund, payerOperator, RefundRefused, SET_ASIDE_CAUSE, waitingReason } from './refund-rule.js';

/*
 * The refunds' amounts (story 08-07), by hand: R1 to R9 of spec.md. N1: 13 000 F of books and 1 000 F
 * of delivery, 1 690 F of fee on the reader (15 690). N2: the fees shared, 845 + 845 (14 845).
 */
const N1 = { booksXaf: 13_000, deliveryFeeXaf: 1_000, buyerFeeXaf: 1_690, shopFeeXaf: 0 };
const N2 = { booksXaf: 13_000, deliveryFeeXaf: 1_000, buyerFeeXaf: 845, shopFeeXaf: 845 };
const LINES = [
  { orderItemId: 'a', quantity: 1, unitPriceXaf: 4_000 },
  { orderItemId: 'b', quantity: 1, unitPriceXaf: 4_000 },
  { orderItemId: 'c', quantity: 1, unitPriceXaf: 5_000 },
];
const held = (order: typeof N1, refunded = 0) => {
  const parts = escrowParts(order, refunded);
  return parts.shopXaf + parts.revenueXaf;
};

describe('what a refund of money held gives back (story 08-07)', () => {
  it('R1, R2: one book of 4 000 with its part of the reader’s fee, never delivery nor the shop’s fee', () => {
    const r1 = heldRefund(N1, LINES, 0, 15_690, { itemIds: ['a'] });
    expect(r1).toEqual({ amountXaf: 4_520, booksXaf: 4_000, whole: false, items: [{ orderItemId: 'a', quantity: 1, amountXaf: 4_000 }] });
    expect(escrowParts(N1, 4_000)).toEqual({ shopXaf: 10_000, revenueXaf: 1_170 });
    const r2 = heldRefund(N2, LINES, 0, 14_845, { itemIds: ['a'] });
    expect(r2).toMatchObject({ amountXaf: 4_260, booksXaf: 4_000, whole: false });
    expect(escrowParts(N2, 4_000)).toEqual({ shopXaf: 9_415, revenueXaf: 1_170 });
  });

  it('R3, R4: the whole order gives back all that is held, delivery and fees included', () => {
    for (const [order, total] of [
      [N1, 15_690],
      [N2, 14_845],
    ] as const) {
      const whole = heldRefund(order, LINES, 0, total, 'ALL');
      expect(whole).toMatchObject({ amountXaf: total, booksXaf: 13_000, whole: true });
      expect(whole!.items.map((item) => item.orderItemId)).toEqual(['a', 'b', 'c']);
    }
  });

  it('R5: every book chosen but not the whole order keeps the delivery held; without delivery, nothing is left', () => {
    expect(heldRefund(N1, LINES, 0, 15_690, { itemIds: ['a', 'b', 'c'] })).toMatchObject({ amountXaf: 14_690, booksXaf: 13_000, whole: false });
    expect(escrowParts(N1, 13_000)).toEqual({ shopXaf: 1_000, revenueXaf: 0 });
    expect(heldRefund({ ...N1, deliveryFeeXaf: 0 }, LINES, 0, 14_690, { itemIds: ['a', 'b', 'c'] })).toMatchObject({ amountXaf: 14_690, whole: true });
  });

  it('R6: after R1, the rest is 11 170, 15 690 in all', () => {
    const rest = heldRefund(N1, LINES.slice(1), 4_000, held(N1, 4_000), 'ALL');
    expect(rest).toMatchObject({ amountXaf: 11_170, booksXaf: 9_000, whole: true });
    expect(4_520 + rest!.amountXaf).toBe(15_690);
  });

  it('R8: three books of 105 F, fee 41, one by one: the fee parts are 14, 13, 14, in all 356', () => {
    const fees = serviceFees({ booksXaf: 315, rates: { commissionRateBps: 1_000, providerFeeBps: 300, buyerShareBps: 10_000 } });
    const order = { booksXaf: 315, deliveryFeeXaf: 0, ...fees };
    expect(fees.buyerFeeXaf).toBe(41);
    const lines = ['a', 'b', 'c'].map((orderItemId) => ({ orderItemId, quantity: 1, unitPriceXaf: 105 }));
    const amounts = lines.map((line, i) => heldRefund(order, lines.slice(i), 105 * i, held(order, 105 * i), { itemIds: [line.orderItemId] })!.amountXaf);
    expect(amounts).toEqual([119, 118, 119]);
    expect(amounts.reduce((a, b) => a + b)).toBe(356);
  });

  it('a held amount that is not the order’s parts, or a line of no such order, is refused', () => {
    expect(() => heldRefund(N1, LINES, 0, 15_691, 'ALL')).toThrow(RefundRefused);
    expect(() => heldRefund(N1, LINES, 0, 31_380, 'ALL')).toThrow(RefundRefused);
    expect(() => heldRefund(N1, LINES, 0, 15_690, { itemIds: ['z'] })).toThrow(RefundRefused);
    expect(() => heldRefund(N1, LINES, 0, 15_690, { itemIds: [] })).toThrow(RefundRefused);
    // More books than are left: never above what is held.
    expect(() => heldRefund(N1, LINES, 12_000, held(N1, 12_000), { itemIds: ['a'] })).toThrow(RefundRefused);
    expect(heldRefund({ ...N1, deliveryFeeXaf: 0 }, LINES, 13_000, 0, 'ALL')).toBeNull();
  });
});

describe('why money is given back (story 08-07)', () => {
  it('every outcome of a collection that paid nothing has its cause', () => {
    const others = Object.values(PaymentOrderOutcome).filter((outcome) => outcome !== 'PAID');
    expect(Object.keys(SET_ASIDE_CAUSE).sort()).toEqual([...others].sort());
    expect(SET_ASIDE_CAUSE.ALREADY_PAID).toBe('DOUBLE_PAYMENT');
    expect(SET_ASIDE_CAUSE.SHOP_SUSPENDED).toBe('SHOP_SUSPENDED_PAID');
    for (const outcome of ['EXPIRED', 'RELEASED', 'PAYMENT_EXPIRED', 'CANCELLED', 'NOT_FOUND'] as const) expect(SET_ASIDE_CAUSE[outcome]).toBe('LATE_PAYMENT');
    expect(DISPUTE_CAUSE).toEqual({ SHOP: 'DISPUTE_AGREED', OWNER: 'DISPUTE_DECIDED' });
  });
});

describe('whether a refund may leave by itself (story 08-07)', () => {
  const payer = { msisdn: '671731400', operator: 'MTN' as const, lastTry: true };
  /** The day's limit, all of it still free. */
  const ROOM = 1_000_000;

  it('the number that paid, MTN, up to 500 000 F: it leaves', () => {
    expect(waitingReason(payer, 500_000, false, ROOM)).toBeNull();
  });

  it('a number that may not be the one that paid, or masked: NUMBER_UNKNOWN', () => {
    expect(waitingReason({ ...payer, lastTry: false }, 100, true, ROOM)).toBe('NUMBER_UNKNOWN');
    expect(waitingReason({ ...payer, msisdn: '*******00' }, 100, true, ROOM)).toBe('NUMBER_UNKNOWN');
  });

  it('500 001 F: ABOVE_MAX, also for an Orange number allowed to leave', () => {
    expect(waitingReason(payer, 500_001, false, ROOM)).toBe('ABOVE_MAX');
    expect(waitingReason({ ...payer, msisdn: '699731400', operator: 'ORANGE' }, 500_001, false, ROOM)).toBe('ABOVE_MAX');
  });

  it('an Orange number, by its prefix or by what the payment was: ORANGE_NUMBER while the switch is off', () => {
    expect(waitingReason({ ...payer, msisdn: '699731400', operator: 'MTN' }, 100, false, ROOM)).toBe('ORANGE_NUMBER');
    expect(waitingReason({ ...payer, operator: 'ORANGE' }, 100, false, ROOM)).toBe('ORANGE_NUMBER');
    expect(waitingReason({ ...payer, msisdn: '699731400', operator: 'ORANGE' }, 100, true, ROOM)).toBeNull();
    // The door of the money refuses a number sent under the other operator: the prefix wins when it says one.
    expect(payerOperator('671731400', 'ORANGE')).toBe('MTN');
    expect(payerOperator('699731400', 'MTN')).toBe('ORANGE');
    expect(payerOperator('620000000', 'ORANGE')).toBe('ORANGE');
  });

  it('more than what is left of the day’s limit: DAILY_LIMIT, after every other reason', () => {
    expect(waitingReason(payer, 150_000, false, 100_000)).toBe('DAILY_LIMIT');
    expect(waitingReason(payer, 100_000, false, 100_000)).toBeNull();
    expect(waitingReason(payer, 100, false, -1)).toBe('DAILY_LIMIT');
    expect(waitingReason(payer, 500_001, false, 0)).toBe('ABOVE_MAX');
    expect(waitingReason({ ...payer, operator: 'ORANGE' }, 150_000, false, 0)).toBe('ORANGE_NUMBER');
  });
});
