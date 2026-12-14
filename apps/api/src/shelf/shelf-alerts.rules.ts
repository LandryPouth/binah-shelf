/*
 * The shelf's alerts (story 11-06): when a kept copy's price drop or its return to stock is
 * worth a WhatsApp message. Pure: the sweep reads the copies and writes the baselines.
 */

/** A drop is at least this share of the baseline (5 %)… */
export const PRICE_DROP_MIN_PERCENT = 5;
/** …and at least this many francs: below either, a « drop » is noise (a 50 F rounding). */
export const PRICE_DROP_MIN_XAF = 200;
/** At most one price-drop message per reader in this time. */
export const PRICE_DROP_INTERVAL_MS = 7 * 24 * 60 * 60_000;
/**
 * At most one back-in-stock message per kept copy in this time: a copy held whole by a checkout
 * is « out », and the hold expires after 15 minutes, so anyone could otherwise send a paid
 * WhatsApp message to every reader who keeps it at each sweep (review 11-06 round 2).
 */
export const BACK_IN_STOCK_INTERVAL_MS = 24 * 60 * 60_000;

/** What the shelf remembers of a kept copy: the price last announced (or kept at), and whether it was in stock. */
export type ShelfBaseline = { seenPriceXaf: number; seenInStock: boolean };

/**
 * The copy as the catalog reads it now (`catalog/public`). `announceable`: it exists, its seller
 * has not withdrawn it, and its shop is approved; a copy that is not is never announced.
 */
export type CopyNow = { priceXaf: number; inStock: boolean; announceable: boolean };

/** What a sweep does with one kept copy: a drop to announce, and its stock back, gone, or unchanged. */
export type ShelfChange = { price: 'drop' | 'none'; stock: 'back' | 'out' | 'same' };

const NOTHING: ShelfChange = { price: 'none', stock: 'same' };

/** `current` is at least 5 % and at least 200 F under `seen`. */
export function isPriceDrop(seenPriceXaf: number, currentPriceXaf: number): boolean {
  const drop = seenPriceXaf - currentPriceXaf;
  return drop >= PRICE_DROP_MIN_XAF && drop * 100 >= PRICE_DROP_MIN_PERCENT * seenPriceXaf;
}

/**
 * One kept copy against what the catalog says now. The baseline never climbs with a rise (a rise
 * then a fall back near the old price is no deal: criterion 2), and a drop on a copy no one can
 * buy waits until it is back in stock. A copy gone, withdrawn or of a shop not approved changes
 * nothing: it is never announced, and its baselines stay for when it comes back.
 */
export function shelfChange(baseline: ShelfBaseline, copy: CopyNow | undefined): ShelfChange {
  if (!copy?.announceable) return NOTHING;
  const stock = !baseline.seenInStock && copy.inStock ? 'back' : baseline.seenInStock && !copy.inStock ? 'out' : 'same';
  // Back in stock: its message gives the price, so the same copy is not a drop as well (the sweep
  // lowers its baseline to that price instead).
  const price = stock !== 'back' && copy.inStock && isPriceDrop(baseline.seenPriceXaf, copy.priceXaf) ? 'drop' : 'none';
  return { price, stock };
}

/** The reader's last price-drop message (`null`: none yet) is at least 7 days old. */
export function priceDropAllowed(lastNotifiedAt: Date | null, now: Date): boolean {
  return lastNotifiedAt === null || now.getTime() - lastNotifiedAt.getTime() >= PRICE_DROP_INTERVAL_MS;
}

/** The copy's last back-in-stock message (`null`: none yet) is at least 24 hours old. */
export function backInStockAllowed(lastNotifiedAt: Date | null, now: Date): boolean {
  return lastNotifiedAt === null || now.getTime() - lastNotifiedAt.getTime() >= BACK_IN_STOCK_INTERVAL_MS;
}
