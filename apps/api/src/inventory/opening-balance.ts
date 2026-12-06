import { Prisma } from '../generated/prisma/client.js';
import { STOCK_MAX } from './stock-rules.js';

/**
 * A new copy's opening stock (story 05-01): its quantity and one `OPENING_BALANCE` movement by
 * `actorId`, inside the creation's transaction `tx`. The copy is written at 0 by `listings`, which
 * never writes `Listing.quantity` itself (inventory-writes.spec.ts); this sets it only while it is
 * still 0, so it opens once. Answers the quantity written.
 */
export async function openingBalance(
  tx: Prisma.TransactionClient,
  copy: { listingId: string; storeId: string },
  quantity: number,
  actorId: string,
): Promise<number> {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > STOCK_MAX) throw new RangeError(`An opening quantity is 1–${STOCK_MAX}, not ${quantity}`);
  const opened = await tx.$executeRaw(Prisma.sql`
    UPDATE "Listing" SET "quantity" = ${quantity}
    WHERE "id" = ${copy.listingId}::uuid AND "storeId" = ${copy.storeId}::uuid AND "quantity" = 0`);
  if (opened !== 1) throw new Error(`Listing ${copy.listingId} has no stock to open`);
  await tx.stockMovement.create({
    data: { listingId: copy.listingId, storeId: copy.storeId, type: 'OPENING_BALANCE', delta: quantity, quantityAfter: quantity, actorId },
  });
  return quantity;
}
