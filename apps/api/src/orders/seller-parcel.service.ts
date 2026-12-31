import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import type { OrderStatus } from '../generated/prisma/enums.js';
import { removedCovers, shelfRefsOf } from '../listings/public/index.js';
import type { QueuedNotification } from '../notifications/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedOrSuspendedShop, ownApprovedShop } from '../shops/public/index.js';
import { contactOpen } from './contact.js';
import { orderCommissionXaf, sellerPayoutXaf } from './commission.js';
import { handoverCodeMatches } from './handover-code.js';
import { HANDOVER_LOCKS_MAX, HANDOVER_WINDOW_MS, afterWrongCode, handoverGate } from './handover-lock.js';
import { handoverCodeSecret } from './handover.config.js';
import { orderTimeline } from './order-timeline.js';
import { OrderTracking } from './order-tracking.js';
import { transition } from './order-transitions.js';
import { pickupWindow } from './pickup-window.js';
import type { SellerParcelDto } from './seller-parcel.dto.js';

const REF = /^BNH-\d{4}-\d{4}$/;
/** What a shop ever sees of an order: from its payment on (as « Vos colis », story 07-06). */
const SHOP_VISIBLE: readonly OrderStatus[] = ['PAID', 'ACCEPTED', 'READY_FOR_HANDOVER', 'HANDED_OVER'];

const orderNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'ORDER_NOT_FOUND', 'Cette commande est introuvable.');
export const itemNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'ORDER_ITEM_NOT_FOUND', 'Ce livre ne fait pas partie de la commande.');
const notInPreparation = () => new ApiError(HttpStatus.CONFLICT, 'PARCEL_NOT_IN_PREPARATION', 'Ce colis ne se prépare pas maintenant : acceptez la commande d’abord, ou il est déjà prêt.');
const itemsNotPicked = () => new ApiError(HttpStatus.CONFLICT, 'ITEMS_NOT_PICKED', 'Cochez chaque livre avant de dire le colis prêt.');
const notReady = () => new ApiError(HttpStatus.CONFLICT, 'ORDER_NOT_READY', 'Ce colis n’est pas encore prêt : dites-le prêt avant de le remettre.');
const alreadyHandedOver = () => new ApiError(HttpStatus.CONFLICT, 'ORDER_ALREADY_HANDED_OVER', 'Ce colis est déjà remis.');
const wrongCode = (triesLeft: number) =>
  new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'HANDOVER_CODE_WRONG', `Ce n’est pas le bon code. Encore ${triesLeft} essai(s).`, { triesLeft });
const codeLocked = (until: Date) =>
  new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'HANDOVER_CODE_LOCKED', 'Trop de codes erronés : la remise est bloquée un moment.', { until: until.toISOString() });
const codeBlocked = () => new ApiError(HttpStatus.LOCKED, 'HANDOVER_CODE_BLOCKED', 'Le client doit demander un nouveau code.');

const PARCEL_SELECT = {
  id: true,
  ref: true,
  status: true,
  mode: true,
  buyerId: true,
  storeId: true,
  createdAt: true,
  booksXaf: true,
  deliveryFeeXaf: true,
  commissionRateBps: true,
  recipientName: true,
  recipientPhone: true,
  district: true,
  addressLine: true,
  landmark: true,
  delayLabel: true,
  pickupSlot: true,
  pickupDay: true,
  pickupFrom: true,
  pickupTo: true,
  delay: true,
  pickupAddress: true,
  paidAt: true,
  acceptBy: true,
  acceptedAt: true,
  readyAt: true,
  handedOverAt: true,
  handedOverByAdmin: true,
  handoverCodeLocks: true,
  buyer: { select: { name: true } },
  items: {
    select: { id: true, listingId: true, title: true, language: true, author: true, editionLabel: true, condition: true, quantity: true, unitPriceXaf: true, photoUrl: true, pickedAt: true, storeName: true },
    orderBy: [{ title: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.OrderSelect;
type ParcelRow = Prisma.OrderGetPayload<{ select: typeof PARCEL_SELECT }>;

type Locked = { id: string; status: OrderStatus; handoverCodeGeneration: number; handoverCodeLocks: number };

/**
 * « Préparer un colis » (story 07-07): one order of the caller's own approved shop, from its
 * payment on, read in full for the shop (the buyer's phone only once accepted, owner's decision of
 * 12/12/2026), its books ticked one by one while ACCEPTED, then « Colis prêt »
 * (ACCEPTED → READY_FOR_HANDOVER) once every book is in hand. Every query is keyed on the shop the
 * session owns: another shop's order, or one before payment, is « introuvable ». A suspended shop
 * still reads its parcels (`ownApprovedOrSuspendedShop`, story 10-03 review 2) but writes need an
 * approved one (`ownApprovedShop`). Writes lock the order row (as « Accepter » does), so a tick
 * never races « Colis prêt ».
 */
@Injectable()
export class SellerParcelService {
  /** Read once: production refuses to start without `HANDOVER_CODE_SECRET` (story 09-01). Never logged. */
  private readonly codeKey = handoverCodeSecret();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly tracking: OrderTracking,
  ) {}

  async parcel(ownerId: string, ref: string): Promise<SellerParcelDto> {
    if (!REF.test(ref)) throw orderNotFound();
    const shop = await ownApprovedOrSuspendedShop(this.prisma, ownerId);
    const row = await this.prisma.order.findFirst({ where: { ref, storeId: shop.id, status: { in: [...SHOP_VISIBLE] } }, select: PARCEL_SELECT });
    if (!row) throw orderNotFound();
    return this.dto(this.prisma, row);
  }

  /** Ticks (`picked`) or unticks one book, only while the order is ACCEPTED (409 `PARCEL_NOT_IN_PREPARATION` otherwise). */
  async pick(ownerId: string, ref: string, itemId: string, picked: boolean, now: Date = new Date()): Promise<SellerParcelDto> {
    if (!REF.test(ref)) throw orderNotFound();
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lock(tx, ownerId, ref);
      if (order.status !== 'ACCEPTED') throw notInPreparation();
      const item = await tx.orderItem.findFirst({ where: { id: itemId, orderId: order.id }, select: { id: true, pickedAt: true } });
      if (!item) throw itemNotFound();
      // A repeat keeps the first moment: ticking twice is one tick.
      if (picked && !item.pickedAt) await tx.orderItem.update({ where: { id: item.id }, data: { pickedAt: now } });
      if (!picked && item.pickedAt) await tx.orderItem.update({ where: { id: item.id }, data: { pickedAt: null } });
      return this.dto(tx, await tx.order.findUniqueOrThrow({ where: { id: order.id }, select: PARCEL_SELECT }));
    });
  }

  /**
   * « Colis prêt »: ACCEPTED → READY_FOR_HANDOVER with `readyAt` and a history row naming the
   * seller, once every book is ticked (409 `ITEMS_NOT_PICKED` otherwise). Already ready: the same
   * answer, nothing new. PAID: 409 `PARCEL_NOT_IN_PREPARATION`.
   */
  async ready(ownerId: string, ref: string, now: Date = new Date()): Promise<SellerParcelDto> {
    if (!REF.test(ref)) throw orderNotFound();
    let queued: QueuedNotification | undefined;
    const parcel = await this.prisma.$transaction(async (tx) => {
      const order = await this.lock(tx, ownerId, ref);
      if (order.status === 'ACCEPTED') {
        if ((await tx.orderItem.count({ where: { orderId: order.id, pickedAt: null } })) > 0) throw itemsNotPicked();
        await tx.order.update({ where: { id: order.id }, data: { readyAt: now } });
        if (!(await transition(tx, order, 'READY_FOR_HANDOVER', ownerId, now))) throw new Error(`Order ${ref} moved under its lock`);
        queued = await this.tracking.queue(tx, order.id, 'ORDER_READY', now);
      } else if (order.status !== 'READY_FOR_HANDOVER') {
        throw notInPreparation();
      }
      return this.dto(tx, await tx.order.findUniqueOrThrow({ where: { id: order.id }, select: PARCEL_SELECT }));
    });
    // Story 09-02: the reader's `ORDER_READY`, after the commit and never awaited (a failure stays in the outbox).
    if (queued) void queued.deliver();
    return parcel;
  }

  /**
   * « Valider la remise » (story 09-01): the shop types the reader's code. READY_FOR_HANDOVER and
   * the right code: HANDED_OVER with `handedOverAt` and `handedOverBy`, an `ok` attempt, the history
   * row and the journal line `ORDER_HANDED_OVER`, in one transaction under the order's lock (a double
   * tap waits, then reads it handed over). A wrong code: an attempt row, 422 `HANDOVER_CODE_WRONG`
   * with the tries left; the 5th wrong in 15 minutes, and every call after it while 5 are in the
   * window, 429 `HANDOVER_CODE_LOCKED` until the oldest leaves it (the right code too, uncounted).
   * The refusals are thrown after the commit, so the wrong attempts stay. Already HANDED_OVER: the
   * same code answers the parcel, another 409 `ORDER_ALREADY_HANDED_OVER`, neither counted. PAID or
   * ACCEPTED: 409 `ORDER_NOT_READY`. The code itself is never stored nor written in any answer.
   * Story 09-03: only the current generation's wrong codes count (a renewal starts afresh); the
   * 5th wrong code of a window adds a lock to the generation, and its 3rd lock blocks the code:
   * that call and every one after it, the right code too, are 423 `HANDOVER_CODE_BLOCKED`, uncounted,
   * until the reader asks a new code.
   * Story 09-02: the handover queues the reader's `ORDER_HANDED_OVER`, sent once committed.
   */
  async handover(ownerId: string, ref: string, code: string, at?: Date): Promise<SellerParcelDto> {
    if (!REF.test(ref)) throw orderNotFound();
    let queued: QueuedNotification | undefined;
    const outcome = await this.prisma.$transaction(async (tx): Promise<{ refused: ApiError } | { parcel: SellerParcelDto }> => {
      const order = await this.lock(tx, ownerId, ref);
      // Read the clock once the lock is held (review 1, P3): an attempt's time follows its commit order.
      const now = at ?? new Date();
      const matches = () => handoverCodeMatches(this.codeKey, order.id, order.handoverCodeGeneration, code);
      if (order.status === 'HANDED_OVER') return matches() ? { parcel: await this.read(tx, order.id) } : { refused: alreadyHandedOver() };
      if (order.status !== 'READY_FOR_HANDOVER') return { refused: notReady() };

      const generation = order.handoverCodeGeneration;
      const wrong = (
        await tx.handoverCodeAttempt.findMany({
          where: { orderId: order.id, generation, ok: false, createdAt: { gt: new Date(now.getTime() - HANDOVER_WINDOW_MS) } },
          orderBy: { createdAt: 'asc' },
          select: { createdAt: true },
        })
      ).map((attempt) => attempt.createdAt);
      // Every wrong code of this generation, at any pace (review 1, P1): the drip that keeps 4 in each
      // window never makes a lock, so the total bounds the guessing.
      const wrongTotal = await tx.handoverCodeAttempt.count({ where: { orderId: order.id, generation, ok: false } });
      const gate = handoverGate(order.handoverCodeLocks, wrong, wrongTotal);
      if (gate.state === 'blocked') return { refused: codeBlocked() };
      if (gate.state === 'locked') return { refused: codeLocked(gate.until) };

      const ok = matches();
      await tx.handoverCodeAttempt.create({ data: { orderId: order.id, actorId: ownerId, ok, generation, createdAt: now } });
      if (!ok) {
        const outcome = afterWrongCode(order.handoverCodeLocks, wrong, wrongTotal, now);
        if (outcome.locks !== order.handoverCodeLocks) await tx.order.update({ where: { id: order.id }, data: { handoverCodeLocks: outcome.locks } });
        if (outcome.refusal === 'wrong') return { refused: wrongCode(outcome.triesLeft) };
        return { refused: outcome.refusal === 'locked' ? codeLocked(outcome.until) : codeBlocked() };
      }
      await tx.order.update({ where: { id: order.id }, data: { handedOverAt: now, handedOverBy: ownerId } });
      if (!(await transition(tx, order, 'HANDED_OVER', ownerId, now))) throw new Error(`Order ${ref} moved under its lock`);
      await this.audit.record(tx, {
        actorId: ownerId,
        action: 'ORDER_HANDED_OVER',
        subjectType: 'Order',
        subjectId: order.id,
        before: { status: 'READY_FOR_HANDOVER' },
        after: { status: 'HANDED_OVER', handedOverAt: now.toISOString(), orderRef: ref },
      });
      queued = await this.tracking.queue(tx, order.id, 'ORDER_HANDED_OVER', now);
      return { parcel: await this.read(tx, order.id) };
    });
    if (queued) void queued.deliver();
    if ('refused' in outcome) throw outcome.refused;
    return outcome.parcel;
  }

  private async read(tx: Prisma.TransactionClient, orderId: string): Promise<SellerParcelDto> {
    return this.dto(tx, await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: PARCEL_SELECT }));
  }

  /** The order `ref` of the caller's shop, from its payment on, its row locked until the transaction ends. */
  private async lock(tx: Prisma.TransactionClient, ownerId: string, ref: string): Promise<Locked> {
    const shop = await ownApprovedShop(tx, ownerId);
    const [order] = await tx.$queryRaw<Locked[]>(Prisma.sql`
      SELECT "id", "status"::text AS "status", "handoverCodeGeneration", "handoverCodeLocks" FROM "Order" WHERE "ref" = ${ref} AND "storeId" = ${shop.id}::uuid FOR UPDATE`);
    if (!order || !SHOP_VISIBLE.includes(order.status)) throw orderNotFound();
    return order;
  }

  private async dto(db: Prisma.TransactionClient, row: ParcelRow): Promise<SellerParcelDto> {
    const listingIds = row.items.flatMap((item) => (item.listingId ? [item.listingId] : []));
    const [shelfRefs, removed, paidBefore] = await Promise.all([
      shelfRefsOf(db, row.storeId, listingIds),
      removedCovers(db, row.items.map((item) => item.photoUrl)),
      // « 4e commande chez vous »: this buyer's paid orders at this shop placed up to this one.
      db.order.count({ where: { buyerId: row.buyerId, storeId: row.storeId, paidAt: { not: null }, createdAt: { lte: row.createdAt } } }),
    ]);
    const pickup = row.mode === 'CUSTOMER_PICKUP';
    const open = contactOpen(row.status);
    return {
      ref: row.ref,
      status: row.status,
      mode: row.mode,
      // The shop's name as the order froze it: « ici <shop> » in the WhatsApp message (story 11-08).
      shopName: row.items[0]?.storeName ?? '',
      itemCount: row.items.reduce((sum, item) => sum + item.quantity, 0),
      handoverLabel: pickup ? row.pickupSlot : row.delayLabel,
      delay: pickup ? null : row.delay,
      pickupWindow: pickup ? pickupWindow(row) : null,
      pickupAddress: pickup ? row.pickupAddress : null,
      paidAt: row.paidAt,
      acceptBy: row.acceptBy,
      acceptedAt: row.acceptedAt,
      readyAt: row.readyAt,
      handedOverAt: row.handedOverAt,
      // Story 09-03: the owner confirmed it by hand (« Remise confirmée par Binah Shelf »), and
      // whether the code is blocked (« Le client doit demander un nouveau code. »). Never the code.
      handedOverByAdmin: row.handedOverByAdmin,
      handoverBlocked: row.status === 'READY_FOR_HANDOVER' && row.handoverCodeLocks >= HANDOVER_LOCKS_MAX,
      // A shop sees an order from its payment on: never one ended unpaid, so no history is needed.
      timeline: orderTimeline(row, []),
      items: row.items.map((item) => ({
        id: item.id,
        title: item.title,
        language: item.language,
        author: item.author,
        editionLabel: item.editionLabel,
        condition: item.condition,
        quantity: item.quantity,
        unitPriceXaf: item.unitPriceXaf,
        photoUrl: item.photoUrl && removed.has(item.photoUrl) ? null : item.photoUrl,
        shelfRef: (item.listingId && shelfRefs.get(item.listingId)) ?? null,
        pickedAt: item.pickedAt,
      })),
      buyer: {
        name: row.recipientName ?? row.buyer.name,
        district: pickup ? null : row.district,
        // Story 11-08: the street and the landmark, like the phone, only once the shop has accepted.
        addressLine: pickup || !open ? null : row.addressLine,
        landmark: pickup || !open ? null : row.landmark,
        phone: open ? row.recipientPhone : null,
        // An order set PAID by hand has no `paidAt`: it still counts as one.
        nthOrder: row.paidAt ? paidBefore : paidBefore + 1,
      },
      money: {
        booksXaf: row.booksXaf,
        deliveryFeeXaf: row.deliveryFeeXaf,
        commissionRateBps: row.commissionRateBps,
        commissionXaf: row.commissionRateBps === null ? null : orderCommissionXaf(row.booksXaf, row.commissionRateBps),
        payoutXaf:
          row.commissionRateBps === null
            ? null
            : sellerPayoutXaf({ booksXaf: row.booksXaf, deliveryFeeXaf: row.deliveryFeeXaf, commissionRateBps: row.commissionRateBps }),
      },
    };
  }
}
