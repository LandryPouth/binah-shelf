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

/**
 * « Alerte stock bas à » (story 05-04, decided by the human on 05/12/2026): a threshold per copy,
 * 1 by default, 0–99, 0 = never an alert. The API holds the same bounds
 * (`apps/api/src/inventory/stock-state.ts`, its spec checks they agree; CHECK
 * Listing_lowStockThreshold_range in the database).
 */
export const STOCK_ALERT_RULES = {
  thresholdMin: 0,
  thresholdMax: 99,
  thresholdDefault: 1,
} as const;

/**
 * Where a copy's stock stands, as the API answers it per row of « Mes livres » (`stockState`) and
 * counts it in its summary: the browser filters on it, never recomputes it.
 * - `LOW` « Stock bas »: published, threshold above 0, on hand above 0 and available
 *   (on hand − held) at or below the threshold;
 * - `SOLD_OUT` « Épuisé »: published, nothing on hand;
 * - `IN_STOCK`: published, neither;
 * - `OFF_SALE`: a draft or a withdrawn copy, never low nor sold out (not for sale).
 * « Réservé » is apart: held copies (`reservedQuantity > 0`), whatever the status.
 */
export const STOCK_STATES = ["LOW", "SOLD_OUT", "IN_STOCK", "OFF_SALE"] as const;
export type StockState = (typeof STOCK_STATES)[number];
