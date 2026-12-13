import type { RecentSale } from '../catalog/public/index.js';
import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';

/**
 * The copies of the orders paid since `since` (story 16-03): an order at or past `PAID`, dated by
 * its payment (by its creation when set paid by hand, without `paidAt`). One row per copy and
 * buyer: the catalog counts distinct buyers per book, never shows who.
 */
export function recentSales(prisma: PrismaService, since: Date): Promise<RecentSale[]> {
  return prisma.$queryRaw<RecentSale[]>(Prisma.sql`
    SELECT DISTINCT i."listingId", o."buyerId"::text AS "buyer"
    FROM "OrderItem" i
    JOIN "Order" o ON o."id" = i."orderId"
    WHERE i."listingId" IS NOT NULL
      AND o."status" IN ('PAID'::"OrderStatus", 'ACCEPTED'::"OrderStatus", 'READY_FOR_HANDOVER'::"OrderStatus")
      AND COALESCE(o."paidAt", o."createdAt") >= ${since}`);
}
