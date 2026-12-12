import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { OrderStatus } from '../generated/prisma/enums.js';
import { StockHolds } from '../inventory/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { transition } from './order-transitions.js';
import { commissionRateBps, orderAcceptHours } from './payment.config.js';

/**
 * What `markPaid` answers:
 * - `ok: true`: the order is paid (now, or already: a repeat answers the same payment, nothing new);
 * - `ok: false`: nothing changed. `EXPIRED` / `RELEASED`: a hold can no longer be sold (epic 08 owns
 *   the late payment, brief §6.3); `PAYMENT_EXPIRED` / `CANCELLED`: the order ended before;
 *   `NOT_FOUND`: no such order.
 */
export type MarkPaidResult =
  // The facts are null only for an order set paid by hand, never through `markPaid`.
  | { ok: true; orderId: string; ref: string; status: OrderStatus; paidAt: Date | null; acceptBy: Date | null; commissionRateBps: number | null }
  | { ok: false; reason: 'NOT_FOUND' | 'EXPIRED' | 'RELEASED' | 'PAYMENT_EXPIRED' | 'CANCELLED' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAID_ON: readonly OrderStatus[] = ['PAID', 'ACCEPTED', 'READY_FOR_HANDOVER'];

/** Thrown inside the transaction when a hold cannot be sold: rolls every sale of the order back. */
class HoldNotSold extends Error {
  constructor(readonly reason: 'NOT_FOUND' | 'EXPIRED' | 'RELEASED') {
    super(`hold not sold: ${reason}`);
  }
}

/**
 * The order side of a payment (story 07-06), for epic 08's verified webhook and, until then, the dev
 * script `order:mark-paid`. Never reachable over HTTP (rule A4: only the provider confirms a payment).
 */
@Injectable()
export class OrderPayments {
  /** Read once: a bad `ORDER_ACCEPT_HOURS` or `COMMISSION_RATE_BPS` stops the API at start. */
  readonly acceptHours = orderAcceptHours();
  readonly rateBps = commissionRateBps();

  constructor(
    private readonly prisma: PrismaService,
    private readonly holds: StockHolds,
  ) {}

  /**
   * Marks the order `orderId` paid at `now`, all or nothing, in one transaction: the order row is
   * locked first (`FOR UPDATE`, as the reader's cancel and the expiry do), then each of its holds
   * becomes a sale (`StockHolds.convertToSaleIn`), then the payment's facts are written (`paidAt`,
   * `acceptBy` = `now` + `ORDER_ACCEPT_HOURS`, the commission rate, rule A2) and the order moves
   * `PENDING_PAYMENT → PAID` with a history row (no actor: the system). Idempotent: an order already
   * paid answers its payment, nothing new. A hold that can no longer be sold answers its reason and
   * nothing changes, the stock included.
   */
  async markPaid(orderId: string, now: Date = new Date()): Promise<MarkPaidResult> {
    if (typeof orderId !== 'string' || !UUID.test(orderId)) return { ok: false, reason: 'NOT_FOUND' };
    try {
      return await this.prisma.$transaction((tx) => this.payIn(tx, orderId, now));
    } catch (error) {
      if (error instanceof HoldNotSold) return { ok: false, reason: error.reason };
      throw error;
    }
  }

  private async payIn(tx: Prisma.TransactionClient, orderId: string, now: Date): Promise<MarkPaidResult> {
    const [order] = await tx.$queryRaw<Array<{ id: string; ref: string; status: OrderStatus }>>(Prisma.sql`
      SELECT "id", "ref", "status"::text AS "status" FROM "Order" WHERE "id" = ${orderId}::uuid FOR UPDATE`);
    if (!order) return { ok: false, reason: 'NOT_FOUND' };
    if (PAID_ON.includes(order.status)) return this.paid(tx, order.id);
    if (order.status !== 'PENDING_PAYMENT') return { ok: false, reason: order.status as 'PAYMENT_EXPIRED' | 'CANCELLED' };

    const holds = await tx.stockReservation.findMany({ where: { holderRef: order.id }, select: { id: true }, orderBy: { listingId: 'asc' } });
    if (holds.length === 0) throw new HoldNotSold('NOT_FOUND');
    for (const hold of holds) {
      const sale = await this.holds.convertToSaleIn(tx, hold.id, now);
      if (!sale.ok) throw new HoldNotSold(sale.reason);
    }
    await tx.order.update({
      where: { id: order.id },
      data: { paidAt: now, acceptBy: new Date(now.getTime() + this.acceptHours * 3_600_000), commissionRateBps: this.rateBps },
    });
    // The row is locked: no one else moved it.
    if (!(await transition(tx, order, 'PAID', null, now))) throw new Error(`Order ${order.ref} moved under its lock`);
    return this.paid(tx, order.id);
  }

  private async paid(tx: Prisma.TransactionClient, orderId: string): Promise<MarkPaidResult> {
    const row = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { id: true, ref: true, status: true, paidAt: true, acceptBy: true, commissionRateBps: true },
    });
    return { ok: true, orderId: row.id, ref: row.ref, status: row.status, paidAt: row.paidAt, acceptBy: row.acceptBy, commissionRateBps: row.commissionRateBps };
  }
}
