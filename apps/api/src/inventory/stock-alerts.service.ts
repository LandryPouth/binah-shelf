import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedShop, ownShop } from '../shops/public/index.js';
import type { StockSummaryDto, StockThresholdResultDto } from './stock-alerts.dto.js';
import { listingNotFound, listingRemoved } from './stock-movements.service.js';
import { STOCK_STATE_SQL, stockState } from './stock-state.js';

/**
 * Low and sold-out stock (story 05-04): each copy's « Alerte stock bas à », and the shop's counts.
 * The threshold is a setting: its change writes no movement and moves no stock. Writes go through
 * the caller's approved shop read `FOR SHARE` (`ownApprovedShop`); the summary reads the shop it
 * owns, as « Mes livres » lists it (`ownShop`).
 */
/** The eyebrow's totals count what is on the shelf for readers: published copies only (story 05-05). */
const PUBLISHED = Prisma.sql`l."status" = 'PUBLISHED'`;

@Injectable()
export class StockAlertsService {
  constructor(private readonly prisma: PrismaService) {}

  setThreshold(user: SessionUser, listingId: string, threshold: number): Promise<StockThresholdResultDto> {
    return this.prisma.$transaction(async (tx) => {
      const shop = await ownApprovedShop(tx, user.id);
      // Another shop's copy is not the caller's business: unknown, as an unknown id.
      const [row] = await tx.$queryRaw<Array<{ status: 'DRAFT' | 'PUBLISHED' | 'WITHDRAWN'; quantity: number; reservedQuantity: number; lowStockThreshold: number }>>(Prisma.sql`
        UPDATE "Listing" SET "lowStockThreshold" = ${threshold}
        WHERE "id" = ${listingId}::uuid AND "storeId" = ${shop.id}::uuid AND "status" <> 'REMOVED'::"ListingStatus"
        RETURNING "status"::text AS "status", "quantity", "reservedQuantity", "lowStockThreshold"`);
      if (!row) {
        // A copy of the caller's the owner removed (story 10-04) is 409; anything else unknown.
        const removed = await tx.listing.count({ where: { id: listingId, storeId: shop.id, status: 'REMOVED' } });
        throw removed ? listingRemoved() : listingNotFound();
      }
      return { listingId, lowStockThreshold: row.lowStockThreshold, stockState: stockState(row) };
    });
  }

  /**
   * One pass over the shop's copies, each count with the conditions of `stockState`
   * (`STOCK_STATE_SQL`), and the published copies' totals (story 05-05). The value is summed in
   * bigint then read back: 999 copies at the highest price stay far inside a JS integer.
   */
  async summary(user: SessionUser): Promise<StockSummaryDto> {
    const shop = await ownShop(this.prisma, user.id);
    const [row] = await this.prisma.$queryRaw<StockSummaryDto[]>(Prisma.sql`
      SELECT count(*) FILTER (WHERE ${STOCK_STATE_SQL.low})::int AS "low",
             count(*) FILTER (WHERE ${STOCK_STATE_SQL.soldOut})::int AS "soldOut",
             count(*) FILTER (WHERE ${STOCK_STATE_SQL.reserved})::int AS "reserved",
             coalesce(sum(l."quantity") FILTER (WHERE ${PUBLISHED}), 0)::int AS "copies",
             count(*) FILTER (WHERE ${PUBLISHED})::int AS "titles",
             coalesce(sum(l."priceXaf"::bigint * l."quantity") FILTER (WHERE ${PUBLISHED}), 0)::float8 AS "valueXaf"
      FROM "Listing" l WHERE l."storeId" = ${shop.id}::uuid`);
    const { low, soldOut, reserved, copies, titles, valueXaf } = row!;
    return { low, soldOut, reserved, copies, titles, valueXaf };
  }
}
