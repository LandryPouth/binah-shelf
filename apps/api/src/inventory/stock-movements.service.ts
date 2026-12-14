import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import type { SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedShop } from '../shops/public/index.js';
import { expireOverdueHolds } from './stock-holds.service.js';
import type { CreateStockMovementDto, StockCorrectionDto } from './stock-movements.dto.js';
import { STOCK_MAX, STOCK_MIN, STOCK_REASONS } from './stock-rules.js';

export const listingNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'LISTING_NOT_FOUND', 'Ce livre est introuvable dans votre boutique.');
/** The owner removed the copy (story 10-04): its seller corrects nothing on it. Same code as `listings`' `listingRemoved`. */
export const listingRemoved = () =>
  new ApiError(HttpStatus.CONFLICT, 'LISTING_REMOVED', 'Binah Shelf a retiré ce livre de la vente : il ne peut plus être modifié. Contactez-nous pour en savoir plus.');
export const stockChanged = () => new ApiError(HttpStatus.CONFLICT, 'STOCK_CHANGED', 'Le stock de ce livre vient de changer.');
/** The correction would leave fewer copies than a checkout holds (story 05-02, decided by the human on 05/12/2026). */
export const stockReserved = (reservedQuantity: number) =>
  new ApiError(
    HttpStatus.CONFLICT,
    'STOCK_RESERVED',
    reservedQuantity > 1
      ? `${reservedQuantity} exemplaires réservés par un paiement en cours.`
      : `${reservedQuantity} exemplaire réservé par un paiement en cours.`,
    { reservedQuantity },
  );

/**
 * « Corriger un stock » (story 05-01): the only writer of `Listing.quantity` after a copy's
 * creation. A correction is one transaction: the caller's approved shop read `FOR SHARE`
 * (`ownApprovedShop`), then one conditional update, then its movement. Any status counts (drafts
 * and withdrawn copies included, decided by the human on 05/12/2026); the status is never touched.
 * From story 05-02 the copy is locked first, its overdue holds expire, and the result may not go
 * below the copies still held (409 `STOCK_RESERVED`). A copy the owner removed (story 10-04) is
 * 409 `LISTING_REMOVED`.
 */
@Injectable()
export class StockMovementsService {
  constructor(private readonly prisma: PrismaService) {}

  correct(user: SessionUser, listingId: string, dto: CreateStockMovementDto, now: Date = new Date()): Promise<StockCorrectionDto> {
    return this.prisma.$transaction(async (tx) => {
      const shop = await ownApprovedShop(tx, user.id);
      // The copy locked before its holds (the holds' lock order), so an overdue one expires first.
      const [mine] = await tx.$queryRaw<{ id: string; status: string }[]>(Prisma.sql`
        SELECT "id", "status"::text AS "status" FROM "Listing" WHERE "id" = ${listingId}::uuid AND "storeId" = ${shop.id}::uuid FOR UPDATE`);
      // Another shop's copy is not the caller's business: unknown, as an unknown id.
      if (!mine) throw listingNotFound();
      // A copy the owner removed (story 10-04): its stock stays as it is, holds included.
      if (mine.status === 'REMOVED') throw listingRemoved();
      await expireOverdueHolds(tx, [listingId], now);
      // One statement: the stock moves only if it still holds what the seller saw and stays within
      // 0–999. A concurrent identical correction waits for this row's lock, then finds the stock
      // changed: it moves once (READ COMMITTED re-reads the row before updating it).
      const [row] = await tx.$queryRaw<Array<{ quantity: number }>>(Prisma.sql`
        UPDATE "Listing" SET "quantity" = "quantity" + ${dto.delta}, "updatedAt" = ${now}
        WHERE "id" = ${listingId}::uuid
          AND "storeId" = ${shop.id}::uuid
          AND "quantity" = ${dto.expectedQuantity}
          AND "quantity" + ${dto.delta} BETWEEN ${STOCK_MIN} AND ${STOCK_MAX}
          AND "quantity" + ${dto.delta} >= "reservedQuantity"
        RETURNING "quantity"`);
      if (!row) {
        // Still what the seller saw: then only the held copies stand in the way.
        const copy = await tx.listing.findUniqueOrThrow({ where: { id: listingId }, select: { quantity: true, reservedQuantity: true } });
        throw copy.quantity === dto.expectedQuantity && copy.quantity + dto.delta < copy.reservedQuantity ? stockReserved(copy.reservedQuantity) : stockChanged();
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
          // Dated by the same clock as the expiry it may follow (`now`), so the history keeps their order.
          createdAt: now,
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
