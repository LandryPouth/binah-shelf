import { Injectable, Logger } from '@nestjs/common';
import { AuditService, SYSTEM_ACTOR_ID } from '../audit/public/index.js';
import { deliverLater } from '../common/mail/deliver-later.js';
import { MailSender } from '../common/mail/mail-sender.js';
import { composeMail, recipientLocale, webLink } from '../common/mail/templates.js';
import { ErrorReporter } from '../common/reporting/error-reporter.js';
import { openOn } from '../disputes/public/index.js';
import { adminContacts } from '../identity/public/index.js';
import { balanceOf } from '../ledger/public/index.js';
import { type EscrowFacts, lockEscrowFacts, notHandedOverAmong, notHandedOverIds } from '../orders/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { databaseNow } from './database-clock.js';
import type { LateOrderCountDto, LateOrderListDto } from './escrow.dto.js';

/** A paid order is late when it is still not handed over this long after its payment. */
export const LATE_AFTER_MS = 7 * 24 * 3_600_000;
/** Rows of the guichet's list. */
const LIST_MAX = 100;

/**
 * The paid orders not handed over after 7 days (story 08-13, rule A8): their money stays held, is
 * never released nor refunded on its own, and the owner is told once. The list is read live; the
 * journal's line and the email are written once per order (`OrderEscrow.lateAlertAt`).
 */
@Injectable()
export class LateOrders {
  private readonly logger = new Logger(LateOrders.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mail: MailSender,
    private readonly reporter: ErrorReporter,
  ) {}

  /** `GET /v1/admin/escrow/late/count`, for the desk's home: two queries, whatever the money held open. */
  async count(): Promise<LateOrderCountDto> {
    const late = await notHandedOverIds(this.prisma, await this.cutoff());
    return { total: await this.prisma.orderEscrow.count({ where: { closedAt: null, orderId: { in: late } } }) };
  }

  /** `GET /v1/admin/escrow/late`: the late orders now, the oldest payment first. */
  async list(): Promise<LateOrderListDto> {
    const open = await this.prisma.orderEscrow.findMany({ where: { closedAt: null }, select: { orderId: true } });
    const late = await notHandedOverAmong(this.prisma, open.map((escrow) => escrow.orderId), await this.cutoff());
    const orders = [];
    for (const order of late.slice(0, LIST_MAX)) {
      orders.push({
        ref: order.ref,
        shopName: order.storeName,
        paidAt: order.paidAt!,
        heldXaf: await balanceOf(this.prisma, 'ESCROW_HELD', { orderId: order.id }),
        disputeOpen: await openOn(this.prisma, order.id),
      });
    }
    return { total: late.length, orders };
  }

  /**
   * Marks each order newly late, with its journal line, then sends one email naming them all to each
   * admin. Answers how many. An email that fails is logged and not sent again: the list remains.
   */
  async alert(): Promise<number> {
    const open = await this.prisma.orderEscrow.findMany({ where: { closedAt: null, lateAlertAt: null }, select: { orderId: true, operationId: true } });
    const cutoff = await this.cutoff();
    const candidates = await notHandedOverAmong(this.prisma, open.map((escrow) => escrow.orderId), cutoff);
    const told: EscrowFacts[] = [];
    for (const candidate of candidates) {
      try {
        if (await this.mark(candidate.id, cutoff)) told.push(candidate);
      } catch (error) {
        const operationId = open.find((escrow) => escrow.orderId === candidate.id)?.operationId;
        this.reporter.capture(error, { source: 'payment', errorCode: 'LATE_ORDER_ALERT_FAILED', ...(operationId ? { operationId } : {}) });
        this.logger.error(`Order ${candidate.id} not marked late: ${error instanceof Error ? error.name : typeof error}`);
      }
    }
    if (told.length > 0) await this.tell(told.map((order) => order.ref));
    return told.length;
  }

  private async cutoff(): Promise<Date> {
    return new Date((await databaseNow(this.prisma)).getTime() - LATE_AFTER_MS);
  }

  /** Under the order's lock, so a handover under way is waited for; written only if never written. */
  private mark(orderId: string, cutoff: Date): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const order = await lockEscrowFacts(tx, orderId);
      if (!order || (await notHandedOverAmong(tx, [orderId], cutoff)).length === 0) return false;
      const { count } = await tx.orderEscrow.updateMany({ where: { orderId, closedAt: null, lateAlertAt: null }, data: { lateAlertAt: await databaseNow(tx) } });
      if (count !== 1) return false;
      const heldXaf = await balanceOf(tx, 'ESCROW_HELD', { orderId });
      await this.audit.record(tx, { actorId: SYSTEM_ACTOR_ID, action: 'ORDER_NOT_HANDED_OVER_SEVEN_DAYS', subjectType: 'Order', subjectId: orderId, after: { orderRef: order.ref, amountXaf: heldXaf } });
      return true;
    });
  }

  private async tell(refs: string[]): Promise<void> {
    const admins = await adminContacts(this.prisma);
    if (admins.length === 0) this.logger.warn(`No admin with a confirmed address to tell of ${refs.length} late order(s)`);
    for (const admin of admins) {
      const locale = recipientLocale(admin.locale);
      const request = { key: 'lateOrders' as const, params: { count: String(refs.length), refs: refs.join(', ') }, link: webLink('/admin/orders', locale) };
      deliverLater(this.mail, this.logger, () => composeMail(admin.email, locale, request), 'Late orders email not delivered', { orders: refs.length });
    }
  }
}
