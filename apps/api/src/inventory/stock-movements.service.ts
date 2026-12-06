import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import type { SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedShop } from '../shops/public/index.js';
import type { CreateStockMovementDto, StockCorrectionDto } from './stock-movements.dto.js';
import { STOCK_MAX, STOCK_MIN, STOCK_REASONS } from './stock-rules.js';

export const listingNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'LISTING_NOT_FOUND', 'Ce livre est introuvable dans votre boutique.');
export const stockChanged = () => new ApiError(HttpStatus.CONFLICT, 'STOCK_CHANGED', 'Le stock de ce livre vient de changer.');

/**
 * « Corriger un stock » (story 05-01): the only writer of `Listing.quantity` after a copy's
 * creation. A correction is one transaction: the caller's approved shop read `FOR SHARE`
 * (`ownApprovedShop`), then one conditional update, then its movement. Any status counts (drafts
 * and withdrawn copies included, decided by the human on 05/12/2026); the status is never touched.
 */
@Injectable()
export class StockMovementsService {
  constructor(private readonly prisma: PrismaService) {}

  correct(user: SessionUser, listingId: string, dto: CreateStockMovementDto): Promise<StockCorrectionDto> {
    return this.prisma.$transaction(async (tx) => {
      const shop = await ownApprovedShop(tx, user.id);
      // One statement: the stock moves only if it still holds what the seller saw and stays within
      // 0–999. A concurrent identical correction waits for this row's lock, then finds the stock
      // changed: it moves once (READ COMMITTED re-reads the row before updating it).
      const [row] = await tx.$queryRaw<Array<{ quantity: number }>>(Prisma.sql`
        UPDATE "Listing" SET "quantity" = "quantity" + ${dto.delta}, "updatedAt" = ${new Date()}
        WHERE "id" = ${listingId}::uuid
          AND "storeId" = ${shop.id}::uuid
          AND "quantity" = ${dto.expectedQuantity}
          AND "quantity" + ${dto.delta} BETWEEN ${STOCK_MIN} AND ${STOCK_MAX}
        RETURNING "quantity"`);
      if (!row) {
        // Another shop's copy is not the caller's business: unknown, as an unknown id.
        const mine = await tx.listing.findFirst({ where: { id: listingId, storeId: shop.id }, select: { id: true } });
        throw mine ? stockChanged() : listingNotFound();
      }
      const movement = await tx.stockMovement.create({
        data: {
          listingId,
          storeId: shop.id,
          type: STOCK_REASONS[dto.reason].type,
          reason: dto.reason,
          delta: dto.delta,
          quantityAfter: row.quantity,
          note: dto.note ?? null,
          actorId: user.id,
        },
      });
      return {
        listingId,
        quantity: row.quantity,
        movement: {
          id: movement.id,
          type: movement.type,
          reason: movement.reason,
          delta: movement.delta,
          quantityAfter: movement.quantityAfter,
          note: movement.note,
          createdAt: movement.createdAt.toISOString(),
        },
      };
    });
  }
}
