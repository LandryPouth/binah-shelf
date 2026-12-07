import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import type { Prisma } from '../generated/prisma/client.js';
import { accountAuthors, type SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedShop } from '../shops/public/index.js';
import { decodeHistoryCursor, encodeHistoryCursor } from './stock-history-cursor.js';
import type { StockHistoryLineDto, StockHistoryPageDto } from './stock-history.dto.js';
import { listingNotFound } from './stock-movements.service.js';

/** Lines per page. */
export const HISTORY_PAGE_SIZE = 20;

const invalidCursor = () => new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_CURSOR', 'Cette suite de mouvements n’est plus valable : rechargez la page.');

/**
 * « Derniers mouvements » and a book's history (story 05-03): read only, the caller's approved shop
 * only (as a correction: a reader or a pending shop's seller gets 403). Movements are kept forever:
 * nothing here deletes one. Authors come from `identity/public` in one read per page.
 */
@Injectable()
export class StockHistoryService {
  constructor(private readonly prisma: PrismaService) {}

  async shop(user: SessionUser, cursor: string | undefined): Promise<StockHistoryPageDto> {
    const shop = await ownApprovedShop(this.prisma, user.id);
    return this.page({ storeId: shop.id }, cursor);
  }

  async listing(user: SessionUser, listingId: string, cursor: string | undefined): Promise<StockHistoryPageDto> {
    const shop = await ownApprovedShop(this.prisma, user.id);
    // Another shop's copy is not the caller's business: unknown, as an unknown id.
    const mine = await this.prisma.listing.findFirst({ where: { id: listingId, storeId: shop.id }, select: { id: true } });
    if (!mine) throw listingNotFound();
    return this.page({ storeId: shop.id, listingId }, cursor);
  }

  private async page(where: Prisma.StockMovementWhereInput, raw: string | undefined): Promise<StockHistoryPageDto> {
    const after = raw === undefined ? null : decodeHistoryCursor(raw);
    if (raw !== undefined && !after) throw invalidCursor();
    const rows = await this.prisma.stockMovement.findMany({
      where: after
        ? { ...where, OR: [{ createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, id: { lt: after.id } }] }
        : where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: HISTORY_PAGE_SIZE + 1,
      select: { id: true, createdAt: true, listingId: true, type: true, reason: true, note: true, delta: true, quantityAfter: true, actorId: true },
    });
    const lines = rows.slice(0, HISTORY_PAGE_SIZE);
    const authors = await accountAuthors(this.prisma, lines.flatMap((row) => (row.actorId ? [row.actorId] : [])));
    const items = lines.map(({ actorId, createdAt, ...row }): StockHistoryLineDto => {
      const author = actorId ? authors.get(actorId) : undefined;
      return {
        ...row,
        createdAt: createdAt.toISOString(),
        author: !author ? null : author.deleted ? { deleted: true } : { deleted: false, name: author.name },
      };
    });
    const last = lines.at(-1);
    return { items, next: rows.length > HISTORY_PAGE_SIZE && last ? encodeHistoryCursor(last) : null };
  }
}
