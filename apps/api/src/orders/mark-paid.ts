import { Injectable, Logger } from '@nestjs/common';
import { deliverLater } from '../common/mail/deliver-later.js';
import { MailSender } from '../common/mail/mail-sender.js';
import { layoutMail } from '../common/mail/templates.js';
import { Prisma } from '../generated/prisma/client.js';
import type { OrderStatus } from '../generated/prisma/enums.js';
import { StockHolds } from '../inventory/public/index.js';
import { shopContacts } from '../shops/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { newOrderMail } from './new-order-mail.js';
import { transition } from './order-transitions.js';
import { SOLD_STATUSES } from './sold-statuses.js';
import { commissionRateBps, orderAcceptHours } from './payment.config.js';

/**
 * What `markPaid` answers:
 * - `ok: true`: the order is paid (now, or already: a repeat answers the same payment, nothing new);
 * - `ok: false`: nothing changed. `EXPIRED` / `RELEASED`: a hold can no longer be sold (epic 08 owns
 *   the late payment, brief §6.3); `PAYMENT_EXPIRED` / `CANCELLED`: the order ended before;
 *   `SHOP_SUSPENDED`: the shop was suspended after the order was placed (story 10-03): it cannot
 *   take the order, so it is not paid (epic 08 refunds the money received); `NOT_FOUND`: no such order.
 */
export type MarkPaidResult =
  // The facts are null only for an order set paid by hand, never through `markPaid`.
  | { ok: true; orderId: string; ref: string; status: OrderStatus; paidAt: Date | null; acceptBy: Date | null; commissionRateBps: number | null }
  | { ok: false; reason: 'NOT_FOUND' | 'EXPIRED' | 'RELEASED' | 'PAYMENT_EXPIRED' | 'CANCELLED' | 'SHOP_SUSPENDED' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  private readonly logger = new Logger(OrderPayments.name);
  /** The new-order emails still being prepared (their order read), for `settled`. */
  private readonly telling = new Set<Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly holds: StockHolds,
    private readonly mail: MailSender,
  ) {}

  /**
   * Marks the order `orderId` paid at `now`, all or nothing, in one transaction: the order row is
   * locked first (`FOR UPDATE`, as the reader's cancel and the expiry do), then all its holds
   * become sales (`StockHolds.convertHolderToSaleIn`: every copy, then the stock summary, locked up front), then the payment's facts are written (`paidAt`,
   * `acceptBy` = `now` + `ORDER_ACCEPT_HOURS`, the commission rate, rule A2) and the order moves
   * `PENDING_PAYMENT → PAID` with a history row (no actor: the system). Idempotent: an order already
   * paid answers its payment, nothing new. A hold that can no longer be sold answers its reason and
   * nothing changes, the stock included.
   *
   * The call that moved the order to `PAID` then tells the shop owner by email (story 14-05), once
   * the transaction committed and without waiting for it: a repeat, or a concurrent call that found
   * the order already paid under the row lock, sends nothing; a failed email never undoes the
   * payment (logged by `deliverLater`).
   */
  async markPaid(orderId: string, now: Date = new Date()): Promise<MarkPaidResult> {
    if (typeof orderId !== 'string' || !UUID.test(orderId)) return { ok: false, reason: 'NOT_FOUND' };
    let paid: { result: MarkPaidResult; moved: boolean };
    try {
      paid = await this.prisma.$transaction((tx) => this.payIn(tx, orderId, now));
    } catch (error) {
      if (error instanceof HoldNotSold) return { ok: false, reason: error.reason };
      throw error;
    }
    if (paid.moved && paid.result.ok) this.tellShop(paid.result.orderId, paid.result.ref);
    return paid.result;
  }

  /**
   * `markPaid` inside the caller's transaction `tx` (story 08-01: the payment's polling job writes
   * its operation `SUCCEEDED` in the same unit of work as the order's payment). Same rules, same
   * answers; a hold that cannot be sold rolls back only this call's own writes (a savepoint), so the
   * caller still records what it learnt. The shop's new-order email waits for the commit: call
   * `tell()` once `tx` committed (it does nothing when this call did not move the order).
   * `moved`: whether this call paid the order; `ok` without it is an order something else had paid.
   */
  async markPaidIn(tx: Prisma.TransactionClient, orderId: string, now: Date): Promise<{ result: MarkPaidResult; moved: boolean; tell: () => void }> {
    if (typeof orderId !== 'string' || !UUID.test(orderId)) return { result: { ok: false, reason: 'NOT_FOUND' }, moved: false, tell: () => undefined };
    await tx.$executeRaw`SAVEPOINT mark_paid`;
    let paid: { result: MarkPaidResult; moved: boolean };
    try {
      paid = await this.payIn(tx, orderId, now);
    } catch (error) {
      if (!(error instanceof HoldNotSold)) throw error;
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT mark_paid`;
      return { result: { ok: false, reason: error.reason }, moved: false, tell: () => undefined };
    }
    await tx.$executeRaw`RELEASE SAVEPOINT mark_paid`;
    const { result, moved } = paid;
    return { result, moved, tell: () => (moved && result.ok ? this.tellShop(result.orderId, result.ref) : undefined) };
  }

  private async payIn(tx: Prisma.TransactionClient, orderId: string, now: Date): Promise<{ result: MarkPaidResult; moved: boolean }> {
    const [order] = await tx.$queryRaw<Array<{ id: string; ref: string; status: OrderStatus; storeId: string }>>(Prisma.sql`
      SELECT "id", "ref", "status"::text AS "status", "storeId" FROM "Order" WHERE "id" = ${orderId}::uuid FOR UPDATE`);
    if (!order) return { result: { ok: false, reason: 'NOT_FOUND' }, moved: false };
    if (SOLD_STATUSES.includes(order.status)) return { result: await this.paid(tx, order.id), moved: false };
    if (order.status !== 'PENDING_PAYMENT') return { result: { ok: false, reason: order.status as 'PAYMENT_EXPIRED' | 'CANCELLED' }, moved: false };
    // A shop suspended since the order was placed cannot take it (story 10-03, review P2): not paid,
    // nothing sold, its holds left to expire. The row is held (`FOR SHARE`): a suspension in flight
    // waits for this payment, or this payment sees it.
    const [shop] = await tx.$queryRaw<Array<{ status: string }>>(Prisma.sql`
      SELECT "status"::text AS "status" FROM "Store" WHERE "id" = ${order.storeId}::uuid FOR SHARE`);
    if (shop?.status === 'SUSPENDED') return { result: { ok: false, reason: 'SHOP_SUSPENDED' }, moved: false };

    // All the copies, then their stock summary, are locked up front, as a cart's `reserve` does (review P2).
    const sales = await this.holds.convertHolderToSaleIn(tx, order.id, now);
    if (!sales.ok) throw new HoldNotSold(sales.reason);
    await tx.order.update({
      where: { id: order.id },
      data: { paidAt: now, acceptBy: new Date(now.getTime() + this.acceptHours * 3_600_000), commissionRateBps: this.rateBps },
    });
    // The row is locked: no one else moved it.
    if (!(await transition(tx, order, 'PAID', null, now))) throw new Error(`Order ${order.ref} moved under its lock`);
    return { result: await this.paid(tx, order.id), moved: true };
  }

  /**
   * The new-order email to the owner of the order's shop (story 14-05), detached: never throws nor
   * rejects. A shop with no owner (a seed shop) or whose owner account is deleted gets nothing, logged.
   * The order's facts are read after the commit; the buyer's name, phone and address are not read.
   */
  private tellShop(orderId: string, ref: string): void {
    const told = (async () => {
      let order;
      try {
        order = await this.prisma.order.findUniqueOrThrow({
          where: { id: orderId },
          select: {
            ref: true,
            storeId: true,
            mode: true,
            district: true,
            totalXaf: true,
            paidAt: true,
            acceptBy: true,
            items: { select: { title: true, quantity: true }, orderBy: { title: 'asc' } },
          },
        });
      } catch {
        this.logger.error('New order email not sent: the order could not be read', { orderRef: ref, errorCode: 'NEW_ORDER_READ_FAILED' });
        return;
      }
      try {
        // The owner's address and language come from shops (architecture: no module reads another's models).
        const owner = (await shopContacts(this.prisma, [order.storeId])).get(order.storeId);
        if (!owner?.ownerEmail) {
          this.logger.warn('New order email not sent: the shop has no owner to write to', { orderRef: ref });
          return;
        }
        // The move to PAID that called this wrote both in its transaction: null would be a broken invariant.
        const { paidAt, acceptBy } = order;
        if (!paidAt || !acceptBy) throw new Error(`Order ${ref} is PAID without paidAt or acceptBy`);
        const facts = {
          ref: order.ref,
          mode: order.mode,
          district: order.mode === 'CUSTOMER_PICKUP' ? null : order.district,
          totalXaf: order.totalXaf,
          paidAt,
          acceptBy,
          items: order.items,
        };
        const to = owner.ownerEmail;
        const locale = owner.ownerLocale ?? 'fr';
        deliverLater(this.mail, this.logger, () => layoutMail(to, locale, newOrderMail(facts, locale)), 'New order email not delivered', { orderRef: ref });
      } catch {
        this.logger.error('New order email not delivered', { orderRef: ref, errorCode: 'MAIL_UNEXPECTED' });
      }
    })();
    this.telling.add(told);
    void told.finally(() => this.telling.delete(told));
  }

  /**
   * Resolves once every new-order email started so far has been handed to `deliverLater` (or
   * skipped): the dev script awaits it before closing the database. Never rejects.
   */
  async settled(): Promise<void> {
    await Promise.all(this.telling);
  }

  private async paid(tx: Prisma.TransactionClient, orderId: string): Promise<MarkPaidResult> {
    const row = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { id: true, ref: true, status: true, paidAt: true, acceptBy: true, commissionRateBps: true },
    });
    return { ok: true, orderId: row.id, ref: row.ref, status: row.status, paidAt: row.paidAt, acceptBy: row.acceptBy, commissionRateBps: row.commissionRateBps };
  }
}
