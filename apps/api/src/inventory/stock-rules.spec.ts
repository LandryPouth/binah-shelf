import { StockReason } from '../generated/prisma/enums.js';
import { NOTE_FORBIDDEN, NOTE_MAX, reasonFits, STOCK_MAX, STOCK_MIN, STOCK_REASONS, tidyNote } from './stock-rules.js';

type Shared = {
  STOCK_RULES: Record<string, unknown>;
  STOCK_REASONS: Record<string, { signs: number[]; type: string }>;
  stockReasonsFor: (delta: number) => string[];
  LISTING_RULES: { quantityMax: number };
  LISTING_TEXT_FORBIDDEN: RegExp;
  tidyListingText: (value: string) => string;
};

describe('stock rules (story 05-01)', () => {
  // A variable specifier: the API's build never compiles packages/shared.
  const specifier = '@binah/shared';
  const load = async () => (await import(specifier)) as Shared;

  it('match the ones the « Corriger un stock » panel keeps to (packages/shared)', async () => {
    const shared = await load();
    expect(shared.STOCK_RULES).toEqual({ quantityMin: STOCK_MIN, quantityMax: STOCK_MAX, noteMax: NOTE_MAX });
    // Same reasons, same order (the panel's), same signs and types.
    expect(JSON.parse(JSON.stringify(shared.STOCK_REASONS))).toEqual(JSON.parse(JSON.stringify(STOCK_REASONS)));
    expect(Object.keys(STOCK_REASONS).sort()).toEqual(Object.values(StockReason).sort());
    // The opening quantity's ceiling is the stock's (decided by the human on 05/12/2026).
    expect(shared.LISTING_RULES.quantityMax).toBe(STOCK_MAX);
  });

  it('a reason fits only its sign, and the panel offers exactly those', async () => {
    const { stockReasonsFor } = await load();
    for (const delta of [-999, -3, -1, 1, 4, 999]) {
      const fitting = Object.values(StockReason).filter((reason) => reasonFits(reason, delta));
      expect(stockReasonsFor(delta).sort(), String(delta)).toEqual(fitting.sort());
    }
    expect(stockReasonsFor(-1)).toEqual(['SOLD_IN_SHOP', 'DAMAGED', 'LOST', 'COUNT_ERROR']);
    expect(stockReasonsFor(1)).toEqual(['COUNT_ERROR', 'RESTOCK_RECEIVED']);
    expect(stockReasonsFor(0)).toEqual([]);
    expect(reasonFits('RESTOCK_RECEIVED', -1)).toBe(false);
    expect(reasonFits('LOST', 1)).toBe(false);
    expect(reasonFits('COUNT_ERROR', 0)).toBe(false);
    expect(reasonFits('COUNT_ERROR', 1.5)).toBe(false);
  });

  it('a note is tidied and refused as a copy’s texts are', async () => {
    const shared = await load();
    for (const text of ['  Vendu   au comptoir ', 'zéro​largeur', 'nul\u0000', '📚 x']) {
      expect(tidyNote({ value: text }), text).toBe(shared.tidyListingText(text) || undefined);
      expect(NOTE_FORBIDDEN.test(text), text).toBe(shared.LISTING_TEXT_FORBIDDEN.test(text));
    }
    expect(tidyNote({ value: '   ' })).toBeUndefined();
    expect(tidyNote({ value: null })).toBeNull();
  });
});
