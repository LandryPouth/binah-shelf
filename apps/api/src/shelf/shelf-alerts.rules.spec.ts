import {
  BACK_IN_STOCK_INTERVAL_MS,
  backInStockAllowed,
  isPriceDrop,
  PRICE_DROP_INTERVAL_MS,
  PRICE_DROP_MIN_PERCENT,
  PRICE_DROP_MIN_XAF,
  priceDropAllowed,
  shelfChange,
} from './shelf-alerts.rules.js';

const DAY = 24 * 60 * 60_000;
const copy = (priceXaf: number, inStock = true, announceable = true) => ({ priceXaf, inStock, announceable });

describe('shelf alert rules (story 11-06)', () => {
  it('thresholds: 5 % and 200 F, both', () => {
    expect(PRICE_DROP_MIN_PERCENT).toBe(5);
    expect(PRICE_DROP_MIN_XAF).toBe(200);
    expect(isPriceDrop(9_000, 7_500)).toBe(true);
    // 5 % of 9 000 is 450: 450 F under is a drop, 400 F is not.
    expect(isPriceDrop(9_000, 8_550)).toBe(true);
    expect(isPriceDrop(9_000, 8_600)).toBe(false);
    // 200 F on 2 000 F is 10 %; 150 F is 7.5 % but under 200 F.
    expect(isPriceDrop(2_000, 1_800)).toBe(true);
    expect(isPriceDrop(2_000, 1_850)).toBe(false);
    expect(isPriceDrop(9_000, 9_000)).toBe(false);
    expect(isPriceDrop(9_000, 10_000)).toBe(false);
  });

  it('small drop and rise then fall are silent', () => {
    // A drop of 100 F on 9 000 F: nothing, and the baseline stays.
    expect(shelfChange({ seenPriceXaf: 9_000, seenInStock: true }, copy(8_900))).toEqual({ price: 'none', stock: 'same' });
    // A rise to 10 000 F: silent, and the baseline does not climb with it…
    expect(shelfChange({ seenPriceXaf: 9_000, seenInStock: true }, copy(10_000))).toEqual({ price: 'none', stock: 'same' });
    // …so a fall back to 9 500 F is no drop: it is not under 9 000 F minus the threshold.
    expect(shelfChange({ seenPriceXaf: 9_000, seenInStock: true }, copy(9_500))).toEqual({ price: 'none', stock: 'same' });
    // Under 9 000 F minus the threshold, it is one.
    expect(shelfChange({ seenPriceXaf: 9_000, seenInStock: true }, copy(8_500))).toEqual({ price: 'drop', stock: 'same' });
  });

  it('back in stock once, out of stock silently', () => {
    expect(shelfChange({ seenPriceXaf: 5_000, seenInStock: false }, copy(5_000, true))).toEqual({ price: 'none', stock: 'back' });
    expect(shelfChange({ seenPriceXaf: 5_000, seenInStock: true }, copy(5_000, false))).toEqual({ price: 'none', stock: 'out' });
    expect(shelfChange({ seenPriceXaf: 5_000, seenInStock: true }, copy(5_000, true))).toEqual({ price: 'none', stock: 'same' });
    expect(shelfChange({ seenPriceXaf: 5_000, seenInStock: false }, copy(5_000, false))).toEqual({ price: 'none', stock: 'same' });
  });

  it('a drop on a sold-out copy is told by its back-in-stock message, once', () => {
    expect(shelfChange({ seenPriceXaf: 9_000, seenInStock: true }, copy(7_000, false))).toEqual({ price: 'none', stock: 'out' });
    // Back cheaper: one message, the back-in-stock one, which gives the price (review 11-06 round 1).
    expect(shelfChange({ seenPriceXaf: 9_000, seenInStock: false }, copy(7_000, true))).toEqual({ price: 'none', stock: 'back' });
  });

  it('a withdrawn copy, or one of a shop not approved, is never announced and changes nothing', () => {
    expect(shelfChange({ seenPriceXaf: 9_000, seenInStock: false }, copy(5_000, true, false))).toEqual({ price: 'none', stock: 'same' });
    expect(shelfChange({ seenPriceXaf: 9_000, seenInStock: true }, copy(5_000, false, false))).toEqual({ price: 'none', stock: 'same' });
    expect(shelfChange({ seenPriceXaf: 9_000, seenInStock: true }, undefined)).toEqual({ price: 'none', stock: 'same' });
  });

  it('at most one price drop per reader per 7 days', () => {
    const now = new Date('2026-12-14T10:00:00Z');
    expect(PRICE_DROP_INTERVAL_MS).toBe(7 * DAY);
    expect(priceDropAllowed(null, now)).toBe(true);
    expect(priceDropAllowed(new Date(now.getTime() - 2 * DAY), now)).toBe(false);
    expect(priceDropAllowed(new Date(now.getTime() - 7 * DAY + 1), now)).toBe(false);
    expect(priceDropAllowed(new Date(now.getTime() - 7 * DAY), now)).toBe(true);
  });

  it('at most one back-in-stock message per copy per 24 hours (review 11-06 round 2)', () => {
    const now = new Date('2026-12-14T10:00:00Z');
    expect(BACK_IN_STOCK_INTERVAL_MS).toBe(DAY);
    expect(backInStockAllowed(null, now)).toBe(true);
    expect(backInStockAllowed(new Date(now.getTime() - 15 * 60_000), now)).toBe(false);
    expect(backInStockAllowed(new Date(now.getTime() - DAY + 1), now)).toBe(false);
    expect(backInStockAllowed(new Date(now.getTime() - DAY), now)).toBe(true);
  });
});
