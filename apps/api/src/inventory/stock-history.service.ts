import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import type { Prisma } from '../generated/prisma/client.js';
import { StockMovementType } from '../generated/prisma/enums.js';
import { accountAuthors, type SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type OwnShop, ownShop, shopNotApproved } from '../shops/public/index.js';
import { decodeHistoryCursor, encodeHistoryCursor } from './stock-history-cursor.js';
import type { StockHistoryLineDto, StockHistoryPageDto } from './stock-history.dto.js';
import { listingNotFound } from './stock-movements.service.js';

/** Lines per page. */
export const HISTORY_PAGE_SIZE = 20;

/**
 * The types a person writes and the history names: a seller's correction (`STOCK_REASONS`) and an
 * opening balance. Any other line (a hold, a sale, a return, by a buyer or the platform) shows no
 * author, whatever its `actorId`: a buyer's name never reaches the shop through its history.
 */
const AUTHORED: ReadonlySet<StockMovementType> = new Set([
  StockMovementType.OPENING_BALANCE,
  StockMovementType.RESTOCK,
  StockMovementType.MANUAL_ADJUSTMENT,
  StockMovementType.DAMAGE,
  StockMovementType.LOSS,
]);

const invalidCursor = () => new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_CURSOR', 'Cette suite de mouvements n’est plus valable : rechargez la page.');

/**
 * « Derniers mouvements » and a book's history (story 05-03): read only, the caller's own shop, as
 * « Mes livres » reads it (`ownShop`, no row lock: a read gates nothing). A shop approved once keeps
 * its history when its approval is withdrawn; one never approved (pending, a draft, refused or asked
 * for changes before any approval: it has no copy, since only an approved shop writes one) gets 403,
 * as a reader does. Movements are kept forever: nothing here deletes one. Authors come from
 * `identity/public` in one read per page.
 */
@Injectable()
export class StockHistoryService {
  constructor(private readonly prisma: PrismaService) {}

  async shop(user: SessionUser, cursor: string | undefined): Promise<StockHistoryPageDto> {
    const shop = await this.historyShop(user);
    return this.page({ storeId: shop.id }, cursor);
  }

  async listing(user: SessionUser, listingId: string, cursor: string | undefined): Promise<StockHistoryPageDto> {
    const shop = await this.historyShop(user);
    // Another shop's copy is not the caller's business: unknown, as an unknown id.
    const mine = await this.prisma.listing.findFirst({ where: { id: listingId, storeId: shop.id }, select: { id: true } });
    if (!mine) throw listingNotFound();
    // Ownership is proven: the copy alone, so the (listingId, createdAt) index serves the page.
    return this.page({ listingId }, cursor);
  }

  /**
   * The caller's shop if it was ever approved: approved now, or holding a copy (written only while
   * approved), the rule by which « Mes livres » shows its list rather than the way to the application.
   * 403 `SHOP_NOT_APPROVED` otherwise, and without a shop.
   */
  private async historyShop(user: SessionUser): Promise<OwnShop> {
    const shop = await ownShop(this.prisma, user.id);
    if (shop.approved) return shop;
    const listed = await this.prisma.listing.findFirst({ where: { storeId: shop.id }, select: { id: true } });
    if (!listed) throw shopNotApproved();
    return shop;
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
      select: { id: true, createdAt: true, listingId: true, type: true, reason: true, note: true, delta: true, heldDelta: true, quantityAfter: true, actorId: true },
    });
    const lines = rows.slice(0, HISTORY_PAGE_SIZE);
    const actorOf = (row: (typeof lines)[number]) => (row.actorId && AUTHORED.has(row.type) ? row.actorId : null);
    const authors = await accountAuthors(this.prisma, lines.flatMap((row) => actorOf(row) ?? []));
    const items = lines.map((line): StockHistoryLineDto => {
      const { actorId: _actor, createdAt, ...row } = line;
      const actorId = actorOf(line);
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
