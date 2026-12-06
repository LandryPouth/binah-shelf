import type { Prisma } from '../generated/prisma/client.js';
import type { BookCondition } from '../generated/prisma/enums.js';
import { type OthersPriceRange, priceRangeOfOthers } from './in-stock-copies.js';

/**
 * The price hint (story 04-06, decided by the human on 02/12/2026): shown only over this many
 * distinct other shops, so it never tells one competitor's price.
 */
export const PRICE_RANGE_MIN_SHOPS = 3;

export type PriceRange = { minXaf: number; maxXaf: number };

/**
 * « Autres « bon état » : 2 000 – 3 500 F »: the lowest and highest price of the public copies in
 * stock of the work of `editionId` (every edition, story 04-07) in `condition`, in approved shops other than `storeId`; null below
 * `PRICE_RANGE_MIN_SHOPS` shops (copies of one shop count once).
 */
export async function othersPriceRange(
  db: Pick<Prisma.TransactionClient, '$queryRaw'>,
  editionId: string,
  condition: BookCondition,
  storeId: string,
): Promise<PriceRange | null> {
  const [row] = await db.$queryRaw<OthersPriceRange[]>(priceRangeOfOthers(editionId, condition, storeId));
  if (!row || row.shops < PRICE_RANGE_MIN_SHOPS || row.minXaf === null || row.maxXaf === null) return null;
  return { minXaf: row.minXaf, maxXaf: row.maxXaf };
}
