import { Prisma } from '../generated/prisma/client.js';
import { SOLD_STATUSES } from './sold-statuses.js';

/**
 * The copies of the orders paid since `since` (story 16-03), as a SQL fragment the catalog embeds
 * in its one time-limited read: rows `("listingId", "buyer")`, one per copy and buyer, of orders in
 * `SOLD_STATUSES`, dated by their payment (by their creation when set paid by hand, without
 * `paidAt`). The buyers never leave the database: the catalog only counts them per book.
 * `Order_status_paidAt_idx` serves the paid branch.
 */
export function recentSalesSql(since: Date): Prisma.Sql {
  return Prisma.sql`
    SELECT DISTINCT i."listingId", o."buyerId" AS "buyer"
    FROM "Order" o
    JOIN "OrderItem" i ON i."orderId" = o."id"
    WHERE i."listingId" IS NOT NULL
      AND o."status" IN (${Prisma.join(SOLD_STATUSES.map((status) => Prisma.sql`${status}::"OrderStatus"`))})
      AND (o."paidAt" >= ${since} OR (o."paidAt" IS NULL AND o."createdAt" >= ${since}))`;
}
