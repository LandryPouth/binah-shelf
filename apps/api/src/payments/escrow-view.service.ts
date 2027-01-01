import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { openOn, outcomeOf } from '../disputes/public/index.js';
import { type EscrowFacts, escrowFactsByRef } from '../orders/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedOrSuspendedShop } from '../shops/public/index.js';
import type { OrderEscrowDto, OrderEscrowViewDto } from './escrow.dto.js';
import { escrowReleaseConfig } from './escrow-rule.js';

const orderNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'ORDER_NOT_FOUND', 'Cette commande est introuvable.');

/**
 * Where an order's money stands (story 08-13), for its buyer and its shop: a state and its dates,
 * never an amount, worked out from the same facts as the release. Read only.
 */
@Injectable()
export class EscrowViews {
  private readonly config = escrowReleaseConfig();

  constructor(private readonly prisma: PrismaService) {}

  /** The buyer's own order; anyone else's answers as an unknown one. */
  async forBuyer(buyerId: string, ref: string): Promise<OrderEscrowViewDto> {
    const order = await escrowFactsByRef(this.prisma, ref);
    if (!order || order.buyerId !== buyerId) throw orderNotFound();
    return this.view(order);
  }

  /** An order of the caller's shop (approved or suspended), from its payment on, as its parcel page. */
  async forShop(ownerId: string, ref: string): Promise<OrderEscrowViewDto> {
    const shop = await ownApprovedOrSuspendedShop(this.prisma, ownerId);
    const order = await escrowFactsByRef(this.prisma, ref);
    if (!order || order.storeId !== shop.id || !order.paidAt) throw orderNotFound();
    return this.view(order);
  }

  private async view(order: EscrowFacts): Promise<OrderEscrowViewDto> {
    return { escrow: await this.stateOf(order) };
  }

  /** Null: a payment the platform does not follow (not paid, or paid before the ledger). */
  private async stateOf(order: EscrowFacts): Promise<OrderEscrowDto | null> {
    const escrow = await this.prisma.orderEscrow.findUnique({ where: { orderId: order.id } });
    if (!escrow) return null;
    const held = { releasesFrom: null, closedAt: null };
    if (escrow.closedAt) return { state: escrow.closedAs === 'REFUNDED' ? 'REFUNDED' : 'RELEASED', releasesFrom: null, closedAt: escrow.closedAt };
    // The open disputes first, then the outcomes: see `openOn`.
    if (await openOn(this.prisma, order.id)) return { state: 'HELD_DISPUTE', ...held };
    if (escrow.refundBookedAt === null && (await outcomeOf(this.prisma, order.id)).some((settled) => settled.outcome !== 'NO_REFUND')) return { state: 'HELD_REFUND', ...held };
    const handedOver = order.status === 'HANDED_OVER' ? order.handedOverAt : null;
    return { state: 'HELD', releasesFrom: handedOver ? new Date(handedOver.getTime() + this.config.hours * 3_600_000) : null, closedAt: null };
  }
}
