import { Prisma } from '../generated/prisma/client.js';
import type { ListingStatus } from '../generated/prisma/enums.js';

/*
 * « Stock bas », « Épuisé », « Réservé » (story 05-04, decided by the human on 05/12/2026): one
 * definition of each, here, read by « Mes livres » (`stockState` per row, through `inventory/public`)
 * and counted by the summary (`STOCK_STATE_SQL`, the same conditions in SQL beside their TypeScript
 * twin; stock-alerts.e2e-spec.ts holds them equal over a table of cases). The threshold's bounds are
 * `STOCK_ALERT_RULES` of packages/shared (stock-state.spec.ts checks they agree) and CHECK
 * Listing_lowStockThreshold_range (migration 20261207120000_low_stock_threshold).
 */
export const THRESHOLD_MIN = 0;
export const THRESHOLD_MAX = 99;
export const THRESHOLD_DEFAULT = 1;

/** Where a copy's stock stands: `STOCK_STATES` of packages/shared, the same words in the same order. */
export const STOCK_STATES = ['LOW', 'SOLD_OUT', 'IN_STOCK', 'OFF_SALE'] as const;
export type StockState = (typeof STOCK_STATES)[number];

export type StockFacts = { status: ListingStatus; quantity: number; reservedQuantity: number; lowStockThreshold: number };

/**
 * A draft or a withdrawn copy is not for sale: never low nor sold out. A published one is
 * « Épuisé » with nothing on hand (the board's « 0 »: a copy fully held is still on the shelf), and
 * « Stock bas » when its threshold is above 0 and what readers can still take (on hand − held) is at
 * or below it: a last copy held by a payment warns the seller.
 */
export function stockState(copy: StockFacts): StockState {
  if (copy.status !== 'PUBLISHED') return 'OFF_SALE';
  if (copy.quantity === 0) return 'SOLD_OUT';
  if (copy.lowStockThreshold > 0 && copy.quantity - copy.reservedQuantity <= copy.lowStockThreshold) return 'LOW';
  return 'IN_STOCK';
}

/** « Réservé »: copies held for a checkout, whatever the status. */
export const isReserved = (copy: Pick<StockFacts, 'reservedQuantity'>) => copy.reservedQuantity > 0;

/**
 * The same conditions over a `"Listing"` row aliased `l`, for one `count(*) FILTER (WHERE …)` per
 * state (the summary). Kept beside `stockState`, which they must equal.
 */
export const STOCK_STATE_SQL = {
  low: Prisma.sql`l."status" = 'PUBLISHED' AND l."lowStockThreshold" > 0 AND l."quantity" > 0 AND l."quantity" - l."reservedQuantity" <= l."lowStockThreshold"`,
  soldOut: Prisma.sql`l."status" = 'PUBLISHED' AND l."quantity" = 0`,
  reserved: Prisma.sql`l."reservedQuantity" > 0`,
} as const;
