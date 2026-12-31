import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import type { OrderStatus } from '../generated/prisma/enums.js';
import type { QueuedNotification } from '../notifications/public/index.js';
import { shopShareXaf } from '../pricing/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedOrSuspendedShop, ownApprovedShop } from '../shops/public/index.js';
import { transition } from './order-transitions.js';
import { OrderTracking } from './order-tracking.js';
import { pickupWindow } from './pickup-window.js';
import { orderAcceptHours } from './payment.config.js';
import type { SellerOrderCountsDto, SellerOrderRowDto, SellerOrdersDto } from './seller-orders.dto.js';

/** A lane shows at most this many orders; its count is always the full one. */
export const SELLER_LANE_MAX = 100;
const REF = /^BNH-\d{4}-\d{4}$/;
/** What a shop ever sees: an order from its payment on (decided by the owner on 07/12/2026). */
const SHOP_VISIBLE: readonly OrderStatus[] = ['PAID', 'ACCEPTED', 'READY_FOR_HANDOVER', 'HANDED_OVER'];
/** « Remis cette semaine » (story 09-01): the orders handed over in the last 7 days. */
export const HANDED_OVER_DAYS = 7;

const orderNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'ORDER_NOT_FOUND', 'Cette commande est introuvable.');
const notAcceptable = () => new ApiError(HttpStatus.CONFLICT, 'ORDER_NOT_ACCEPTABLE', 'Cette commande ne peut plus être acceptée.');

const GRAPHEMES = new Intl.Segmenter('fr-FR', { granularity: 'grapheme' });

/** « Joël T. »: the first name and the initial of the last word; one word stays as it is. */
export function buyerLabel(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  if (words.length === 1) return words[0]!;
  // The first character as a reader sees it (an accented letter, whatever its encoding).
  const [first] = GRAPHEMES.segment(words[words.length - 1]!);
  const initial = first!.segment.toLocaleUpperCase('fr-FR');
  return `${words[0]} ${initial}.`;
}

const ROW_SELECT = {
  ref: true,
  status: true,
  mode: true,
  booksXaf: true,
  deliveryFeeXaf: true,
  shopFeeXaf: true,
  recipientName: true,
  district: true,
  delayLabel: true,
  delay: true,
  pickupSlot: true,
  pickupDay: true,
  pickupFrom: true,
  pickupTo: true,
  acceptBy: true,
  acceptedAt: true,
  handedOverAt: true,
  buyer: { select: { name: true } },
  items: { select: { quantity: true, title: true, language: true }, orderBy: [{ title: 'asc' }, { id: 'asc' }] },
  // Story 09-04's « Litige » chip: a read of the open dispute, never a write (`disputes` owns the table).
  // The open statuses of `disputes/disputes.service.ts` OPEN_STATUSES, copied: `orders` never imports `disputes`
  // (module cycle). A status added there must be added here; the chip test pins each one.
  disputes: { where: { status: { in: ['OPEN', 'SHOP_ANSWERED', 'ESCALATED'] } }, select: { id: true }, take: 1 },
} satisfies Prisma.OrderSelect;
type Row = Prisma.OrderGetPayload<{ select: typeof ROW_SELECT }>;

function rowDto(row: Row): SellerOrderRowDto {
  return {
    ref: row.ref,
    status: row.status,
    itemCount: row.items.reduce((sum, item) => sum + item.quantity, 0),
    titles: row.items.map((item) => item.title),
    languages: row.items.map((item) => item.language),
    buyer: buyerLabel(row.recipientName ?? row.buyer.name),
    // Only a delivery names the buyer's district; a pickup has none of its own.
    district: row.mode === 'CUSTOMER_PICKUP' ? null : row.district,
    payoutXaf: shopShareXaf(row),
    mode: row.mode,
    handoverLabel: row.mode === 'CUSTOMER_PICKUP' ? row.pickupSlot : row.delayLabel,
    delay: row.mode === 'CUSTOMER_PICKUP' ? null : row.delay,
    pickupWindow: row.mode === 'CUSTOMER_PICKUP' ? pickupWindow(row) : null,
    // Null only for an order set PAID by hand (never through `markPaid`): no countdown then.
    acceptBy: row.acceptBy,
    acceptedAt: row.acceptedAt,
    handedOverAt: row.handedOverAt,
    disputeOpen: row.disputes.length > 0,
  };
}

const handedOverSince = (now: Date) => new Date(now.getTime() - HANDED_OVER_DAYS * 86_400_000);

/**
 * « Vos colis » (story 07-06): the seller's own approved shop's orders from their payment on, and
 * « Accepter ». Every query is keyed on the shop found from the session (`ownApprovedShop`), never
 * on an id from the request: another shop's order is « introuvable », whatever its status, and an
 * order before payment (pending, expired, cancelled) is never seen.
 */
@Injectable()
export class SellerOrdersService {
  /** Read once, as `OrderPayments` reads it: the hours named by « réponse sous N h » are the ones `acceptBy` was set with. */
  private readonly acceptHours = orderAcceptHours();

  constructor(
    private readonly prisma: PrismaService,
    private readonly tracking: OrderTracking,
  ) {}

  async list(ownerId: string, now: Date = new Date()): Promise<SellerOrdersDto> {
    // Reads stay open while the shop is suspended (story 10-03); « Accepter » still needs it approved.
    const shop = await ownApprovedOrSuspendedShop(this.prisma, ownerId);
    const lane = (where: Prisma.OrderWhereInput, orderBy: Prisma.OrderOrderByWithRelationInput[]) =>
      this.prisma.order.findMany({ where: { storeId: shop.id, ...where }, select: ROW_SELECT, orderBy, take: SELLER_LANE_MAX });
    const [toAccept, toPrepare, toHandOver, handedOver, counts] = await Promise.all([
      lane({ status: 'PAID' }, [{ acceptBy: 'asc' }, { ref: 'asc' }]),
      lane({ status: 'ACCEPTED' }, [{ acceptedAt: 'asc' }, { ref: 'asc' }]),
      lane({ status: 'READY_FOR_HANDOVER' }, [{ readyAt: 'asc' }, { ref: 'asc' }]),
      lane({ status: 'HANDED_OVER', handedOverAt: { gte: handedOverSince(now) } }, [{ handedOverAt: 'desc' }, { ref: 'asc' }]),
      this.countsOf(shop.id, now),
    ]);
    return {
      toAccept: toAccept.map(rowDto),
      toPrepare: toPrepare.map(rowDto),
      toHandOver: toHandOver.map(rowDto),
      handedOver: handedOver.map(rowDto),
      counts,
      acceptHours: this.acceptHours,
    };
  }

  async count(ownerId: string, now: Date = new Date()): Promise<SellerOrderCountsDto> {
    const shop = await ownApprovedOrSuspendedShop(this.prisma, ownerId);
    return this.countsOf(shop.id, now);
  }

  /**
   * « Accepter »: `PAID → ACCEPTED` with `acceptedAt` and a history row naming the seller, in one
   * transaction with the order row locked (as `markPaid` and the reader's cancel lock it). Already
   * accepted: the same answer, nothing new. Ready or later: 409 `ORDER_NOT_ACCEPTABLE`. Unknown,
   * another shop's, or not paid: 404 `ORDER_NOT_FOUND`. Story 09-02: the acceptance queues the
   * reader's `ORDER_ACCEPTED` message with it, sent once committed; a repeat sends nothing.
   */
  async accept(ownerId: string, ref: string, now: Date = new Date()): Promise<SellerOrderRowDto> {
    if (!REF.test(ref)) throw orderNotFound();
    let queued: QueuedNotification | undefined;
    const row = await this.prisma.$transaction(async (tx) => {
      const shop = await ownApprovedShop(tx, ownerId);
      const [order] = await tx.$queryRaw<Array<{ id: string; status: OrderStatus }>>(Prisma.sql`
        SELECT "id", "status"::text AS "status" FROM "Order" WHERE "ref" = ${ref} AND "storeId" = ${shop.id}::uuid FOR UPDATE`);
      if (!order || !SHOP_VISIBLE.includes(order.status)) throw orderNotFound();
      if (order.status === 'PAID') {
        await tx.order.update({ where: { id: order.id }, data: { acceptedAt: now } });
        if (!(await transition(tx, order, 'ACCEPTED', ownerId, now))) throw new Error(`Order ${ref} moved under its lock`);
        queued = await this.tracking.queue(tx, order.id, 'ORDER_ACCEPTED', now);
      } else if (order.status !== 'ACCEPTED') {
        throw notAcceptable();
      }
      return rowDto(await tx.order.findUniqueOrThrow({ where: { id: order.id }, select: ROW_SELECT }));
    });
    // After the commit, never awaited: the outbox records a failure, the acceptance stands.
    if (queued) void queued.deliver();
    return row;
  }

  private async countsOf(storeId: string, now: Date): Promise<SellerOrderCountsDto> {
    const [groups, handedOver] = await Promise.all([
      this.prisma.order.groupBy({ by: ['status'], where: { storeId, status: { in: ['PAID', 'ACCEPTED', 'READY_FOR_HANDOVER'] } }, _count: { _all: true } }),
      this.prisma.order.count({ where: { storeId, status: 'HANDED_OVER', handedOverAt: { gte: handedOverSince(now) } } }),
    ]);
    const of = (status: OrderStatus) => groups.find((group) => group.status === status)?._count._all ?? 0;
    return { toAccept: of('PAID'), toPrepare: of('ACCEPTED'), toHandOver: of('READY_FOR_HANDOVER'), handedOver };
  }
}
