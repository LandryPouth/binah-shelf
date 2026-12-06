/**
 * Correcting a copy's stock (story 05-01, decided by the human on 05/12/2026), one source for the
 * « Corriger un stock » panel and the API that enforces it (`apps/api/src/inventory/stock-rules.ts`;
 * the API's build does not compile this package, its stock-rules.spec.ts checks they agree).
 */
export const STOCK_RULES = {
  /** On hand, after any change: 0–999 (the opening quantity is 1–999, `LISTING_RULES`). */
  quantityMin: 0,
  quantityMax: 999,
  /** « Note », optional, trimmed, counted in characters (code points, as the database counts). */
  noteMax: 200,
} as const;

/**
 * The seller's reasons, in the order the panel lists them (board Vendeur-stock): each with the
 * signs it may take (« + » adds copies, « − » takes some away) and the movement type it writes.
 */
export const STOCK_REASONS = {
  SOLD_IN_SHOP: { signs: [-1], type: "MANUAL_ADJUSTMENT" },
  DAMAGED: { signs: [-1], type: "DAMAGE" },
  LOST: { signs: [-1], type: "LOSS" },
  COUNT_ERROR: { signs: [-1, 1], type: "MANUAL_ADJUSTMENT" },
  RESTOCK_RECEIVED: { signs: [1], type: "RESTOCK" },
} as const satisfies Record<string, { signs: ReadonlyArray<-1 | 1>; type: string }>;

export type StockReasonKey = keyof typeof STOCK_REASONS;

/** The reasons a change of `delta` copies may give, in the panel's order; none for 0. */
export function stockReasonsFor(delta: number): StockReasonKey[] {
  if (!Number.isInteger(delta) || delta === 0) return [];
  const sign = delta > 0 ? 1 : -1;
  return (Object.keys(STOCK_REASONS) as StockReasonKey[]).filter((key) => (STOCK_REASONS[key].signs as ReadonlyArray<number>).includes(sign));
}
