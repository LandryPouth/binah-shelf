import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { handoverWindowEnd, openOn, outcomeOf, settledForGood } from '../disputes/public/index.js';
import { balanceOf } from '../ledger/public/index.js';
import { type EscrowFacts, escrowFactsByRef } from '../orders/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedOrSuspendedShop } from '../shops/public/index.js';
import { databaseNow } from './database-clock.js';
import type { EscrowState, OrderEscrowDto, OrderEscrowViewDto } from './escrow.dto.js';
import { escrowParts } from './escrow-parts.js';
import { amountVerdict, escrowReleaseConfig, releaseProgress } from './escrow-rule.js';

const orderNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'ORDER_NOT_FOUND', 'Cette commande est introuvable.');
const stands = (state: EscrowState, over: Partial<OrderEscrowDto> = {}): OrderEscrowDto => ({ state, releasesFrom: null, disputeUntil: null, closedAt: null, ...over });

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

  /**
   * Null: a payment the platform does not follow (not paid, or paid before the ledger). Only what
   * holds now is said: no time once it has passed, none when no release is under way.
   */
  private async stateOf(order: EscrowFacts): Promise<OrderEscrowDto | null> {
    // The balance before the row: a release committing in between is then read as a closed row.
    const heldXaf = await balanceOf(this.prisma, 'ESCROW_HELD', { orderId: order.id });
    const escrow = await this.prisma.orderEscrow.findUnique({ where: { orderId: order.id } });
    if (!escrow) return null;
    if (escrow.closedAt) return stands(escrow.closedAs === 'REFUNDED' ? 'REFUNDED' : 'RELEASED', { closedAt: escrow.closedAt });
    // The open disputes first, then the outcomes: see `openOn`.
    if (await openOn(this.prisma, order.id)) return stands('HELD_DISPUTE');
    if (escrow.refundBookedAt === null && (await outcomeOf(this.prisma, order.id)).some((settled) => settled.outcome !== 'NO_REFUND')) return stands('HELD_REFUND');
    const handedOverAt = order.status === 'HANDED_OVER' ? order.handedOverAt : null;
    if (!handedOverAt) return stands('HELD');
    const disputeUntil = await this.disputeUntil(order.id, handedOverAt);
    const parts = escrowParts(order, escrow.refundedBooksXaf);
    if (!this.config.enabled || amountVerdict(heldXaf, parts.shopXaf + parts.revenueXaf) !== 'RELEASE') return stands('HELD_STOPPED', { disputeUntil });
    const releasesFrom = new Date(handedOverAt.getTime() + this.config.hours * 3_600_000);
    // The database's clock, as the release's.
    const progress = releaseProgress(releasesFrom, await databaseNow(this.prisma));
    if (progress === 'HELD') return stands(progress, { releasesFrom, disputeUntil });
    return stands(progress, progress === 'HELD_STOPPED' ? { disputeUntil } : {});
  }

  /** Until when the reader may still report a problem (the API's clock, which judges an opening); null: no longer. */
  private async disputeUntil(orderId: string, handedOverAt: Date): Promise<Date | null> {
    const until = handoverWindowEnd(handedOverAt);
    return until < new Date() || (await settledForGood(this.prisma, orderId)) ? null : until;
  }
}
