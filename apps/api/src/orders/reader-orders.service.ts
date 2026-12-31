import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import { CartService } from '../cart/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import type { OrderStatus } from '../generated/prisma/enums.js';
import { StockHolds } from '../inventory/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { shopSlugs } from '../shops/public/index.js';
import { decodeOrderCursor, encodeOrderCursor } from './order-cursor.js';
import { HANDOVER_RENEWALS_MAX } from './handover-lock.js';
import { OrderCancelGuards } from './order-cancel-guards.js';
import { OrderExpiry } from './order-expiry.service.js';
import { ORDER_TABS, type OrderTab } from './order-tabs.js';
import { transition } from './order-transitions.js';
import type { BackToCartDto, OrderDto, OrderListDto, OrderSummaryDto } from './orders.dto.js';
import { OrdersService } from './orders.service.js';
import { removedCovers } from '../listings/public/index.js';

/** 20 orders a page (spec). */
export const ORDER_PAGE_SIZE = 20;
const COVERS_MAX = 3;

const orderNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'ORDER_NOT_FOUND', 'Cette commande est introuvable.');
const notCancellable = () => new ApiError(HttpStatus.CONFLICT, 'ORDER_NOT_CANCELLABLE', 'Cette commande ne peut plus être annulée.');
const paymentUnderWay = () =>
  new ApiError(HttpStatus.CONFLICT, 'ORDER_PAYMENT_UNDER_WAY', 'Un paiement est en cours pour cette commande : elle ne peut pas être annulée pour le moment.');
const notRestorable = () =>
  new ApiError(HttpStatus.CONFLICT, 'ORDER_NOT_RESTORABLE', 'Seule une commande annulée ou dont le paiement n’est pas arrivé peut revenir dans le panier.');
const notWaitingForHandover = () => new ApiError(HttpStatus.CONFLICT, 'ORDER_NOT_READY', 'Cette commande n’attend pas sa remise : pas de nouveau code.');
const renewLimit = () => new ApiError(HttpStatus.CONFLICT, 'HANDOVER_CODE_RENEW_LIMIT', 'Vous avez déjà demandé 3 nouveaux codes pour cette commande.');
const invalidCursor = () => new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_CURSOR', 'Cette suite de commandes n’est plus valable : rechargez la page.');

const SUMMARY_SELECT = {
  id: true,
  ref: true,
  status: true,
  mode: true,
  storeId: true,
  totalXaf: true,
  createdAt: true,
  holdExpiresAt: true,
  items: { select: { title: true, language: true, author: true, photoUrl: true, quantity: true, storeName: true, storeDistrict: true }, orderBy: [{ title: 'asc' }, { id: 'asc' }] },
} as const satisfies Prisma.OrderSelect;

/**
 * « Mes commandes » (story 07-05): the reader's orders page by page, the cancel of an unpaid order
 * and « Remettre dans le panier » of an ended one. Every call is keyed on the session's user id;
 * another reader's order is `ORDER_NOT_FOUND`, as an unknown ref. Status changes go through
 * `transition` only; holds are ended through `inventory/public`, the cart refilled through
 * `cart/public`.
 */
@Injectable()
export class ReaderOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly expiry: OrderExpiry,
    private readonly holds: StockHolds,
    private readonly cart: CartService,
    private readonly audit: AuditService,
    private readonly cancelGuards: OrderCancelGuards,
  ) {}

  /**
   * A page of the reader's orders of `tab`, newest first (`createdAt`, then id), with the tabs'
   * counts and when the first order was placed. Their overdue unpaid orders are expired first.
   */
  async list(buyerId: string, tab: OrderTab = 'all', rawCursor?: string, now: Date = new Date()): Promise<OrderListDto> {
    const after = rawCursor === undefined ? null : decodeOrderCursor(rawCursor);
    if (rawCursor !== undefined && !after) throw invalidCursor();
    await this.expiry.expireBuyer(buyerId, now);

    const statuses = [...ORDER_TABS[tab]];
    const where: Prisma.OrderWhereInput = { buyerId, status: { in: statuses } };
    const rows = await this.prisma.order.findMany({
      where: after ? { ...where, OR: [{ createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, id: { lt: after.id } }] } : where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: ORDER_PAGE_SIZE + 1,
      select: SUMMARY_SELECT,
    });
    const page = rows.slice(0, ORDER_PAGE_SIZE);
    const [grouped, first, slugs] = await Promise.all([
      this.prisma.order.groupBy({ by: ['status'], where: { buyerId }, _count: { _all: true } }),
      this.prisma.order.findFirst({ where: { buyerId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { createdAt: true } }),
      shopSlugs(this.prisma, [...new Set(page.map((row) => row.storeId))]),
    ]);
    const removed = await removedCovers(this.prisma, page.flatMap((row) => row.items.slice(0, COVERS_MAX).map((item) => item.photoUrl)));
    const countOf = (name: OrderTab) => {
      const within = new Set<string>(ORDER_TABS[name]);
      return grouped.reduce((sum, row) => sum + (within.has(row.status) ? row._count._all : 0), 0);
    };
    const last = page.at(-1);
    return {
      items: page.map((row): OrderSummaryDto => {
        const shop = row.items[0];
        return {
          ref: row.ref,
          status: row.status,
          mode: row.mode,
          store: { slug: slugs.get(row.storeId) ?? '', name: shop?.storeName ?? '', district: shop?.storeDistrict ?? '', address: null },
          titles: row.items.map((item) => item.title),
          languages: row.items.map((item) => item.language),
          covers: row.items.slice(0, COVERS_MAX).map(({ title, author, photoUrl }) => ({ title, author, photoUrl: photoUrl && removed.has(photoUrl) ? null : photoUrl })),
          count: row.items.reduce((sum, item) => sum + item.quantity, 0),
          totalXaf: row.totalXaf,
          createdAt: row.createdAt,
          holdExpiresAt: row.holdExpiresAt,
        };
      }),
      nextCursor: rows.length > ORDER_PAGE_SIZE && last ? encodeOrderCursor(last) : null,
      counts: { all: countOf('all'), active: countOf('active'), received: countOf('received') },
      since: first?.createdAt ?? null,
    };
  }

  /**
   * The reader cancels their unpaid order: `CANCELLED` with its history row and its holds released,
   * in one transaction (the order's row first, then its copies). Idempotent: an order already
   * cancelled answers as it is. Past its 15 minutes it expires instead, and any status but
   * `PENDING_PAYMENT` or `CANCELLED` is `ORDER_NOT_CANCELLABLE`. While its payment is under way,
   * unknown or received (story 08-01), `ORDER_PAYMENT_UNDER_WAY`: the row is locked first, so a
   * « Payer » at the same time either is seen here or finds the order cancelled and sends nothing.
   */
  async cancel(buyerId: string, ref: string, now: Date = new Date()): Promise<OrderDto> {
    const outcome = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "ref" = ${ref} AND "buyerId" = ${buyerId}::uuid FOR UPDATE`;
      const order = await tx.order.findFirst({ where: { ref, buyerId }, select: { id: true, status: true, holdExpiresAt: true } });
      if (!order) return 'notFound' as const;
      if (await this.expiry.expireIn(tx, order, now)) return 'refused' as const;
      if (order.status === 'CANCELLED') return 'done' as const;
      if (order.status !== 'PENDING_PAYMENT') return 'refused' as const;
      if (await this.cancelGuards.blocked(tx, order.id)) return 'paying' as const;
      if (await transition(tx, order, 'CANCELLED', buyerId, now)) {
        await this.holds.endHolderIn(tx, order.id, now);
        return 'done' as const;
      }
      // Moved meanwhile by another transaction (a second cancel, an expiry, a payment): read it again.
      const again = await tx.order.findUniqueOrThrow({ where: { id: order.id }, select: { status: true } });
      return again.status === 'CANCELLED' ? ('done' as const) : ('refused' as const);
    });
    if (outcome === 'notFound') throw orderNotFound();
    if (outcome === 'refused') throw notCancellable();
    if (outcome === 'paying') throw paymentUnderWay();
    return this.orders.read(buyerId, ref, now);
  }

  /**
   * « Remettre dans le panier »: an order whose payment did not come, or cancelled, puts its copies
   * still available back in the reader's cart (the cart's rules: one shop, a paused shop refused);
   * answers which copies were not. Any other status is `ORDER_NOT_RESTORABLE`.
   */
  async backToCart(buyerId: string, ref: string, now: Date = new Date()): Promise<BackToCartDto> {
    const order = await this.prisma.order.findFirst({
      where: { ref, buyerId },
      select: { id: true, status: true, holdExpiresAt: true, items: { select: { listingId: true, quantity: true, title: true, language: true }, orderBy: [{ title: 'asc' }, { id: 'asc' }] } },
    });
    if (!order) throw orderNotFound();
    let status = order.status;
    if (await this.prisma.$transaction((tx) => this.expiry.expireIn(tx, order, now))) status = 'PAYMENT_EXPIRED';
    if (status !== 'PAYMENT_EXPIRED' && status !== 'CANCELLED') throw notRestorable();
    const { added, unavailable } = await this.cart.restore(buyerId, order.items);
    return { added, unavailable: unavailable.map((item) => ({ listingId: item.listingId, title: item.title, language: item.language })) };
  }

  /**
   * « Obtenir un nouveau code » (story 09-03): while the parcel waits (READY_FOR_HANDOVER), the
   * reader's own order takes a new code generation: the old code stops working at once (the shop's
   * next try with it is 422), the current lock and the blocked state go (only the new generation's
   * wrong codes count), and one `HANDOVER_CODE_RENEWED` line is journaled, in one transaction under
   * the order's row lock. At most 3 per order (409 `HANDOVER_CODE_RENEW_LIMIT`, nothing changes);
   * any other status is 409 `ORDER_NOT_READY`. The code is never journaled.
   */
  async renewHandoverCode(buyerId: string, ref: string, now: Date = new Date()): Promise<OrderDto> {
    const refused = await this.prisma.$transaction(async (tx) => {
      const [order] = await tx.$queryRaw<Array<{ id: string; status: OrderStatus; handoverCodeGeneration: number; handoverCodeRenewals: number }>>(Prisma.sql`
        SELECT "id", "status"::text AS "status", "handoverCodeGeneration", "handoverCodeRenewals" FROM "Order"
        WHERE "ref" = ${ref} AND "buyerId" = ${buyerId}::uuid FOR UPDATE`);
      if (!order) return orderNotFound();
      if (order.status !== 'READY_FOR_HANDOVER') return notWaitingForHandover();
      if (order.handoverCodeRenewals >= HANDOVER_RENEWALS_MAX) return renewLimit();
      const renewals = order.handoverCodeRenewals + 1;
      await tx.order.update({
        where: { id: order.id },
        data: { handoverCodeGeneration: order.handoverCodeGeneration + 1, handoverCodeRenewals: renewals, handoverCodeLocks: 0 },
      });
      await this.audit.record(tx, {
        actorId: buyerId,
        action: 'HANDOVER_CODE_RENEWED',
        subjectType: 'Order',
        subjectId: order.id,
        before: { renewals: order.handoverCodeRenewals },
        after: { renewals, orderRef: ref },
      });
      return null;
    });
    if (refused) throw refused;
    return this.orders.read(buyerId, ref, now);
  }
}
