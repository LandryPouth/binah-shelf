import { STOCK_STATES, type StockFacts, stockState, THRESHOLD_DEFAULT, THRESHOLD_MAX, THRESHOLD_MIN } from './stock-state.js';

type Shared = { STOCK_ALERT_RULES: Record<string, number>; STOCK_STATES: readonly string[] };

const published = (quantity: number, lowStockThreshold = 1, reservedQuantity = 0): StockFacts => ({ status: 'PUBLISHED', quantity, reservedQuantity, lowStockThreshold });

describe('stock states (story 05-04)', () => {
  // A variable specifier: the API's build never compiles packages/shared.
  const specifier = '@binah/shared';

  it('match the bounds and the words « Mes livres » keeps to (packages/shared)', async () => {
    const shared = (await import(specifier)) as Shared;
    expect(shared.STOCK_ALERT_RULES).toEqual({ thresholdMin: THRESHOLD_MIN, thresholdMax: THRESHOLD_MAX, thresholdDefault: THRESHOLD_DEFAULT });
    expect([...shared.STOCK_STATES]).toEqual([...STOCK_STATES]);
  });

  it('threshold zero never warns, five warns at four', () => {
    // A copy at 3 with threshold 0, dropped to 1: never « Stock bas ».
    expect(stockState(published(3, 0))).toBe('IN_STOCK');
    expect(stockState(published(1, 0))).toBe('IN_STOCK');
    // Threshold 5 on a copy at 4: it is.
    expect(stockState(published(4, 5))).toBe('LOW');
    expect(stockState(published(5, 5))).toBe('LOW');
    expect(stockState(published(6, 5))).toBe('IN_STOCK');
  });

  it('judges low on available stock, sold out on hand', () => {
    expect(stockState(published(1))).toBe('LOW');
    expect(stockState(published(2))).toBe('IN_STOCK');
    // A copy at 2 with 2 held: nothing available, still on the shelf: « Stock bas », not « Épuisé ».
    expect(stockState(published(2, 1, 2))).toBe('LOW');
    expect(stockState(published(3, 1, 1))).toBe('IN_STOCK');
    expect(stockState(published(0))).toBe('SOLD_OUT');
    // Sold out whatever the threshold, 0 included.
    expect(stockState(published(0, 0))).toBe('SOLD_OUT');
  });

  it('a draft or a withdrawn copy is never low nor sold out', () => {
    for (const status of ['DRAFT', 'WITHDRAWN'] as const) {
      expect(stockState({ status, quantity: 1, reservedQuantity: 0, lowStockThreshold: 1 })).toBe('OFF_SALE');
      expect(stockState({ status, quantity: 0, reservedQuantity: 0, lowStockThreshold: 5 })).toBe('OFF_SALE');
    }
  });
});
