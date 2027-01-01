import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../../common/errors/api-error.js';
import { disputeOrderById, type EscrowFacts, escrowFactsByRef } from '../../orders/public/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ownApprovedOrSuspendedShop } from '../../shops/public/index.js';
import { escrowParts } from '../escrow-parts.js';
import { HELD_CAUSES } from './refund-rule.js';
import type { OrderRefundDto, OrderRefundsDto, SellerOrderRefundsDto } from './refunds.dto.js';

const orderNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'ORDER_NOT_FOUND', 'Cette commande est introuvable.');

/** What was given back on an order (story 08-07), for its buyer, its shop and the owner. Read only. */
@Injectable()
export class RefundViews {
  constructor(private readonly prisma: PrismaService) {}

  /** The buyer's own order; anyone else's answers as an unknown one. */
  async forBuyer(buyerId: string, ref: string): Promise<OrderRefundsDto> {
    const order = await escrowFactsByRef(this.prisma, ref);
    if (!order || order.buyerId !== buyerId) throw orderNotFound();
    return { refunds: await this.refundsOf(order) };
  }

  /** An order of the caller's shop (approved or suspended), from its payment on: what was taken from its own money. */
  async forShop(ownerId: string, ref: string): Promise<SellerOrderRefundsDto> {
    const shop = await ownApprovedOrSuspendedShop(this.prisma, ownerId);
    const order = await escrowFactsByRef(this.prisma, ref);
    if (!order || order.storeId !== shop.id || !order.paidAt) throw orderNotFound();
    // A payment given back whole (late, twice, a suspended shop) was never the shop's.
    const refunds = await this.refundsOf(order, HELD_CAUSES);
    if (refunds.length === 0) return { refunds, shopReceivesXaf: null };
    const escrow = await this.prisma.orderEscrow.findUnique({ where: { orderId: order.id }, select: { refundedBooksXaf: true, closedAs: true } });
    const shopReceivesXaf = !escrow || escrow.closedAs === 'REFUNDED' ? 0 : escrowParts(order, escrow.refundedBooksXaf).shopXaf;
    return { refunds, shopReceivesXaf };
  }

  /** Any order, for the owner's desk (a dispute's page): the route that calls it is `ADMIN`'s only. */
  async forOwner(ref: string): Promise<OrderRefundsDto> {
    const order = await escrowFactsByRef(this.prisma, ref);
    if (!order) throw orderNotFound();
    return { refunds: await this.refundsOf(order) };
  }

  private async refundsOf(order: EscrowFacts, causes?: readonly OrderRefundDto['cause'][]): Promise<OrderRefundDto[]> {
    const rows = await this.prisma.refund.findMany({
      where: { orderId: order.id, ...(causes ? { cause: { in: [...causes] } } : {}) },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { amountXaf: true, whole: true, cause: true, status: true, createdAt: true, settledAt: true, items: { select: { orderItemId: true } } },
    });
    if (rows.length === 0) return [];
    const titles = new Map(((await disputeOrderById(this.prisma, order.id))?.items ?? []).map((item) => [item.id, item.title]));
    return rows.map(({ amountXaf, whole, cause, status, createdAt, settledAt, items }) => {
      // CLOSED: paid another way by the owner (story 08-20).
      const refunded = status === 'PAID' || status === 'CLOSED';
      const books = items.flatMap((item) => titles.get(item.orderItemId) ?? []).sort((a, b) => a.localeCompare(b));
      return { amountXaf, books, whole, cause, state: refunded ? 'REFUNDED' : 'IN_PROGRESS', at: refunded ? settledAt! : createdAt };
    });
  }
}
