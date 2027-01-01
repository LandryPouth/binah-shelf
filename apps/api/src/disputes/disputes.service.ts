import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AuditService, SYSTEM_ACTOR_ID } from '../audit/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { webLink } from '../common/mail/templates.js';
import { Prisma } from '../generated/prisma/client.js';
import type { DisputeDisagreeReason, DisputeEntryKind, DisputeEscalatedBy, DisputeSide, DisputeStatus } from '../generated/prisma/enums.js';
import { lockActiveAccount } from '../identity/public/index.js';
import { copyPhotoUrls, DisputePhotos, type DisputePhotoOwner } from '../listings/public/index.js';
import { NotificationsService, type QueuedNotification } from '../notifications/public/index.js';
import { disputeOrder, disputeOrderById, type DisputeOrder } from '../orders/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedOrSuspendedShop, ownApprovedShop } from '../shops/public/index.js';
import { DISPUTE_REASONS, DISPUTE_RULES, type DisputeReason, tidyDisputeText } from './dispute-rules.js';
import { canEscalate, committedAt, disputeItems, escalationDue, openableReasons, photosMissing, refundOf } from './dispute-window.js';

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

/** The statuses of an open dispute: one at most per order (`Dispute_one_open_per_order`). */
export const OPEN_STATUSES = ['OPEN', 'SHOP_ANSWERED', 'ESCALATED'] as const satisfies readonly DisputeStatus[];

/** A party of an order's dispute: its buyer, or the owner of its shop. */
export type Party = 'READER' | 'SHOP';

export const DISPUTE_REF = 'Dispute';

const orderNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'ORDER_NOT_FOUND', 'Cette commande est introuvable.');
const accountGone = () => new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Vous devez être connecté.');
const disputeNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'DISPUTE_NOT_FOUND', 'Aucun litige n’est ouvert sur cette commande.');
const disputeClosed = () => new ApiError(HttpStatus.CONFLICT, 'DISPUTE_CLOSED', 'Ce litige est clos.');
/**
 * Once escalated the owner decides (09-05): neither party settles, refunds or escalates again
 * (review 09-04 round 2, Assumption (owner absent)); messages still go in.
 */
function withTheOwner(dispute: { status: string }): void {
  if (dispute.status === 'ESCALATED') throw new ApiError(HttpStatus.CONFLICT, 'DISPUTE_ALREADY_ESCALATED', 'Binah Shelf examine déjà ce litige.');
}

const ENTRY_SELECT = {
  id: true,
  side: true,
  kind: true,
  text: true,
  disagreeReason: true,
  itemIds: true,
  authorId: true,
  createdAt: true,
  photos: { orderBy: { position: 'asc' }, select: { url: true } },
} as const satisfies Prisma.DisputeMessageSelect;

const DISPUTE_SELECT = {
  id: true,
  orderId: true,
  openedById: true,
  reason: true,
  itemIds: true,
  status: true,
  outcome: true,
  refundItemIds: true,
  outcomeBy: true,
  escalatedBy: true,
  openedAt: true,
  shopAnsweredAt: true,
  shopProposedResolvedAt: true,
  resolvedAt: true,
  escalatedAt: true,
  decidedAt: true,
  decisionReason: true,
  messages: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: ENTRY_SELECT },
} as const satisfies Prisma.DisputeSelect;

type DisputeRow = Prisma.DisputeGetPayload<{ select: typeof DISPUTE_SELECT }>;
type Locked = { id: string; status: DisputeStatus; openedAt: Date; shopAnsweredAt: Date | null; shopProposedResolvedAt: Date | null; itemIds: string[] };

/** One step of the thread as a party sees it. */
export type DisputeEntryView = {
  id: string;
  side: DisputeSide;
  kind: DisputeEntryKind;
  text: string | null;
  disagreeReason: DisputeDisagreeReason | null;
  itemIds: string[];
  photos: string[];
  createdAt: Date;
  /** Written by the caller's side. */
  mine: boolean;
  /** The reader's account was deleted since: « Compte supprimé ». */
  authorDeleted: boolean;
};

export type DisputeItemView = {
  id: string;
  title: string;
  /** The copy's language as ordered (story 15-15); null: none was kept. */
  language: string | null;
  author: string;
  quantity: number;
  unitPriceXaf: number;
  photoUrl: string | null;
  /** The shop's side only: its own picking tick (07-07), and the copy's photos today. */
  pickedAt: Date | null;
  copyPhotos: string[];
};

export type DisputeView = {
  orderRef: string;
  storeName: string;
  /** The reasons the reader may open now (none while a dispute is open, and always none for the shop). */
  openable: DisputeReason[];
  items: DisputeItemView[];
  dispute: {
    id: string;
    reason: DisputeReason;
    status: DisputeStatus;
    itemIds: string[];
    outcome: 'REFUND_ALL' | 'REFUND_ITEMS' | 'NO_REFUND' | null;
    refundItemIds: string[];
    outcomeBy: 'SHOP' | 'OWNER' | null;
    escalatedBy: DisputeEscalatedBy | null;
    openedAt: Date;
    shopAnsweredAt: Date | null;
    shopProposedResolvedAt: Date | null;
    resolvedAt: Date | null;
    escalatedAt: Date | null;
    /** The owner's decision (story 09-05): when, and the reason as written; never whom it went against. */
    decidedAt: Date | null;
    decisionReason: string | null;
    /** When a party may ask for Binah Shelf's help (24 h after the opening). */
    escalatesFrom: Date;
    canEscalate: boolean;
    entries: DisputeEntryView[];
  } | null;
};

export type OpenInput = { reason: DisputeReason; text: string; itemIds?: string[]; photoIds?: string[] };
export type MessageInput = { text: string; photoIds?: string[] };
export type DisagreeInput = { reason: DisputeDisagreeReason; text: string; photoIds?: string[] };

/**
 * A reader's dispute on an order and the shop's answers (story 09-04, rule R4). Every route is a
 * party's: the order's buyer, or the owner of the order's shop (its approved shop for a write; its
 * suspended shop still reads); anyone else gets 404 `ORDER_NOT_FOUND`, the answer of an unknown order.
 * The window, the proof and the transitions are `dispute-window.ts`'s, on the server's clock and the
 * order's own dates. No money moves here: a refund the shop agrees to is an outcome epic 08 (08-07)
 * reads through `disputes/public`. Writes `Dispute`, `DisputeMessage`, `DisputePhoto` only.
 */
@Injectable()
export class DisputesService {
  private readonly logger = new Logger(DisputesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly photos: DisputePhotos,
  ) {}

  // ---- Reads -------------------------------------------------------------------------------

  /** `GET /v1/orders/{ref}/dispute`: the buyer's view, with the reasons open now. */
  async readerView(userId: string, ref: string, now = new Date()): Promise<DisputeView> {
    const order = await disputeOrder(this.prisma, ref);
    if (!order || order.buyerId !== userId) throw orderNotFound();
    return this.view(order, 'READER', now);
  }

  /** `GET /v1/seller/orders/{ref}/dispute`: the shop's view (a suspended shop still reads its threads). */
  async shopView(userId: string, ref: string, now = new Date()): Promise<DisputeView> {
    const shop = await ownApprovedOrSuspendedShop(this.prisma, userId);
    const order = await disputeOrder(this.prisma, ref);
    if (!order || order.storeId !== shop.id) throw orderNotFound();
    return this.view(order, 'SHOP', now);
  }

  // ---- The reader --------------------------------------------------------------------------

  /**
   * « Envoyer »: one dispute on the order, within the reason's window, with the proof it needs.
   * `CODE_CONTESTED`, and a reader's 4th dispute in 90 days, go to the owner at once (never refused).
   */
  async open(userId: string, ref: string, input: OpenInput, now = new Date()): Promise<DisputeView> {
    const sent: QueuedNotification[] = [];
    try {
      await this.prisma.$transaction(async (tx) => {
        if (!(await lockActiveAccount(tx, userId))) throw accountGone();
        // One opening at a time per reader (review 09-04 P3): two at once would both count the same
        // past disputes, and a 4th in 90 days would slip past the owner. The account row is only FOR SHARE.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`dispute-open:${userId}`}))`;
        const order = await disputeOrder(tx, ref, true);
        if (!order || order.buyerId !== userId) throw orderNotFound();
        if (!openableReasons(order, now).includes(input.reason))
          throw new ApiError(HttpStatus.CONFLICT, 'DISPUTE_WINDOW_CLOSED', 'Le délai pour signaler un souci sur cette commande est passé.');
        if (await tx.dispute.count({ where: { orderId: order.id, status: { in: [...OPEN_STATUSES] } } })) throw alreadyOpen();
        if (await tx.dispute.count({ where: { orderId: order.id, ...SETTLED_FOR_GOOD } })) throw alreadySettled();
        const photoIds = input.photoIds ?? [];
        if (photosMissing(input.reason, photoIds.length))
          throw new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'DISPUTE_PHOTO_REQUIRED', 'Ajoutez au moins une photo : elle aide la boutique à comprendre.');
        const itemIds = disputeItems(input.reason, order.items.map((item) => item.id), input.itemIds ?? []);
        if (!itemIds) throw new ApiError(HttpStatus.BAD_REQUEST, 'DISPUTE_ITEMS_INVALID', 'Choisissez les livres concernés parmi ceux de la commande.');
        const photos = await this.photos.take(tx, { userId }, photoIds, this.photosSince(order), now);

        const recent = await tx.dispute.count({ where: { openedById: userId, openedAt: { gte: new Date(now.getTime() - DISPUTE_RULES.readerWindowDays * DAY) } } });
        const atOnce = DISPUTE_REASONS[input.reason].escalatesAtOnce || recent >= DISPUTE_RULES.readerDisputesBeforeEscalation;
        const dispute = await tx.dispute.create({
          data: {
            orderId: order.id,
            openedById: userId,
            reason: input.reason,
            itemIds,
            openedAt: now,
            ...(atOnce ? { status: 'ESCALATED', escalatedBy: 'SYSTEM', escalatedAt: now } : {}),
          },
          select: { id: true },
        });
        await this.entry(tx, dispute.id, { authorId: userId, side: 'READER', kind: 'OPENED', text: input.text, at: now }, photos);
        await this.audit.record(tx, { actorId: userId, action: 'DISPUTE_OPENED', subjectType: 'Order', subjectId: order.id, after: { disputeId: dispute.id, reason: input.reason, itemIds } });
        // One millisecond after: the thread lists « ouvert » before « transmis ».
        if (atOnce) await this.escalateIn(tx, dispute.id, order.id, 'SYSTEM', null, new Date(now.getTime() + 1), false);
        if (order.storeOwnerId) sent.push(await this.notifications.notify(tx, { userId: order.storeOwnerId, kind: 'DISPUTE_OPENED', ref: { type: DISPUTE_REF, id: dispute.id }, at: now }));
      });
    } catch (error) {
      throw uniqueOpen(error) ? alreadyOpen() : error;
    }
    await deliver(sent);
    return this.readerView(userId, ref, now);
  }

  // ---- Either party ------------------------------------------------------------------------

  /** « Répondre »: a message on the open dispute; the shop's first answer turns it SHOP_ANSWERED. */
  async message(party: Party, userId: string, ref: string, input: MessageInput, now = new Date()): Promise<DisputeView> {
    return this.write(party, userId, ref, now, async (tx, order, dispute) => {
      const photos = await this.photos.take(tx, this.photoOwner(party, userId, order), input.photoIds ?? [], this.photosSince(order, party), now);
      await this.entry(tx, dispute.id, { authorId: userId, side: party, kind: 'MESSAGE', text: input.text, at: now }, photos);
      if (party === 'SHOP') return this.shopAnswered(tx, order, dispute, now);
      return [];
    });
  }

  /**
   * « Marquer comme résolu ». The shop's proposes it (the reader is asked to confirm); the reader's
   * settles it: RESOLVED with no refund, one `DISPUTE_RESOLVED` line. Twice from the shop: no second step.
   */
  async resolve(party: Party, userId: string, ref: string, now = new Date()): Promise<DisputeView> {
    return this.write(party, userId, ref, now, async (tx, order, dispute) => {
      withTheOwner(dispute);
      if (party === 'SHOP') {
        if (dispute.shopProposedResolvedAt) return [];
        await tx.dispute.update({ where: { id: dispute.id }, data: { shopProposedResolvedAt: now } });
        await this.entry(tx, dispute.id, { authorId: userId, side: 'SHOP', kind: 'PROPOSED_RESOLVED', at: now });
        // A proposal is not an answer (review 09-04 P3): one tap must not stop the 48 h silence clock.
        return this.tellReader(tx, order, dispute.id, now);
      }
      await tx.dispute.update({ where: { id: dispute.id }, data: { status: 'RESOLVED', outcome: 'NO_REFUND', outcomeBy: 'SHOP', resolvedAt: now } });
      await this.entry(tx, dispute.id, { authorId: userId, side: 'READER', kind: 'RESOLVED', at: now });
      await this.audit.record(tx, { actorId: userId, action: 'DISPUTE_RESOLVED', subjectType: 'Order', subjectId: order.id, after: { disputeId: dispute.id, outcome: 'NO_REFUND' } });
      return [];
    });
  }

  /** « Demander l'aide de Binah Shelf »: from 24 h after the opening (409 `DISPUTE_TOO_EARLY` before). */
  async escalate(party: Party, userId: string, ref: string, now = new Date()): Promise<DisputeView> {
    return this.write(party, userId, ref, now, async (tx, order, dispute) => {
      withTheOwner(dispute);
      if (!canEscalate(dispute, now))
        throw new ApiError(HttpStatus.CONFLICT, 'DISPUTE_TOO_EARLY', 'Vous pourrez demander l’aide de Binah Shelf 24 h après l’ouverture du litige.');
      await this.escalateIn(tx, dispute.id, order.id, party, userId, now);
      return [];
    });
  }

  // ---- The shop ----------------------------------------------------------------------------

  /** « Rembourser »: the whole order, or books among the dispute's → RESOLVED by the shop. No money moves here. */
  async refund(userId: string, ref: string, itemIds: string[], now = new Date()): Promise<DisputeView> {
    return this.write('SHOP', userId, ref, now, async (tx, order, dispute) => {
      withTheOwner(dispute);
      const refund = refundOf(order.items.map((item) => item.id), dispute.itemIds, itemIds);
      if (!refund) throw new ApiError(HttpStatus.BAD_REQUEST, 'DISPUTE_REFUND_INVALID', 'Choisissez toute la commande, ou des livres du litige.');
      await tx.dispute.update({
        where: { id: dispute.id },
        data: { status: 'RESOLVED', outcome: refund.outcome, refundItemIds: refund.refundItemIds, outcomeBy: 'SHOP', resolvedAt: now, shopAnsweredAt: dispute.shopAnsweredAt ?? now },
      });
      await this.entry(tx, dispute.id, { authorId: userId, side: 'SHOP', kind: 'REFUND_AGREED', itemIds: refund.refundItemIds, at: now });
      await this.audit.record(tx, {
        actorId: userId,
        action: 'DISPUTE_REFUND_AGREED',
        subjectType: 'Order',
        subjectId: order.id,
        after: { disputeId: dispute.id, outcome: refund.outcome, refundItemIds: refund.refundItemIds },
      });
      return this.tellReader(tx, order, dispute.id, now, { always: true });
    });
  }

  /** « Je ne suis pas d'accord »: a reason of the list and a text → SHOP_ANSWERED. */
  async disagree(userId: string, ref: string, input: DisagreeInput, now = new Date()): Promise<DisputeView> {
    return this.write('SHOP', userId, ref, now, async (tx, order, dispute) => {
      const photos = await this.photos.take(tx, this.photoOwner('SHOP', userId, order), input.photoIds ?? [], this.photosSince(order, 'SHOP'), now);
      await this.entry(tx, dispute.id, { authorId: userId, side: 'SHOP', kind: 'DISAGREE', text: input.text, disagreeReason: input.reason, at: now }, photos);
      return this.shopAnswered(tx, order, dispute, now);
    });
  }

  // ---- The sweep, the outbox, the deletion hook --------------------------------------------

  /**
   * The escalation sweep (rule R4): an open dispute the shop left unanswered 48 h, or still unsettled
   * 3 days after the opening → ESCALATED by « Système », one journal line each. Returns how many.
   */
  async escalateDue(now = new Date()): Promise<number> {
    const since = new Date(now.getTime() - DISPUTE_RULES.shopSilenceHours * HOUR);
    const candidates = await this.prisma.dispute.findMany({
      where: { status: { in: ['OPEN', 'SHOP_ANSWERED'] }, openedAt: { lte: since } },
      select: { id: true, orderId: true, status: true, shopAnsweredAt: true, openedAt: true },
      orderBy: { openedAt: 'asc' },
    });
    let escalated = 0;
    for (const candidate of candidates) {
      if (!escalationDue(candidate, now)) continue;
      const done = await this.prisma.$transaction(async (tx) => {
        const [locked] = await tx.$queryRaw<Locked[]>`SELECT "id", "status", "openedAt", "shopAnsweredAt", "shopProposedResolvedAt", "itemIds" FROM "Dispute" WHERE "id" = ${candidate.id}::uuid FOR UPDATE`;
        if (!locked || !escalationDue(locked, now)) return false;
        await this.escalateIn(tx, candidate.id, candidate.orderId, 'SYSTEM', null, now);
        return true;
      });
      if (done) escalated++;
    }
    if (escalated > 0) this.logger.log(`Disputes escalated by the sweep: ${escalated}`);
    return escalated;
  }

  /** `DISPUTE_OPENED` to the shop's owner: the order's ref and the parcel page; never the reader's text or photos. */
  async openedMessage(disputeId: string, language: 'fr' | 'en'): Promise<string[] | null> {
    const order = await this.orderOfDispute(disputeId);
    return order ? [order.ref, webLink(`/seller/orders/${order.ref}`, language)] : null;
  }

  /** `DISPUTE_ANSWERED` to the reader: the shop, the order's ref and its page; never the shop's text. */
  async answeredMessage(disputeId: string, language: 'fr' | 'en'): Promise<string[] | null> {
    const order = await this.orderOfDispute(disputeId);
    return order ? [order.storeName, order.ref, webLink(`/orders/${order.ref}`, language)] : null;
  }

  /** An account deleted: its disputes and entries stay (a commercial record), without it (« Compte supprimé »). */
  async forgetAccount(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.dispute.updateMany({ where: { openedById: userId }, data: { openedById: null } });
    await tx.disputeMessage.updateMany({ where: { authorId: userId }, data: { authorId: null } });
  }

  // ---- Inside ------------------------------------------------------------------------------

  /**
   * One write of a party on the order's open dispute, in one transaction: the caller's account
   * (and, for the shop, its approved shop) checked, the order locked FOR SHARE, the dispute locked
   * FOR UPDATE; the queued messages delivered after the commit. 404 `DISPUTE_NOT_FOUND` when the
   * order never had one, 409 `DISPUTE_CLOSED` when the latest is settled or decided.
   */
  private async write(
    party: Party,
    userId: string,
    ref: string,
    now: Date,
    step: (tx: Prisma.TransactionClient, order: DisputeOrder, dispute: Locked) => Promise<QueuedNotification[]>,
  ): Promise<DisputeView> {
    const sent = await this.prisma.$transaction(async (tx) => {
      if (!(await lockActiveAccount(tx, userId))) throw accountGone();
      const shop = party === 'SHOP' ? await ownApprovedShop(tx, userId) : null;
      const order = await disputeOrder(tx, ref, true);
      if (!order || (party === 'READER' ? order.buyerId !== userId : order.storeId !== shop!.id)) throw orderNotFound();
      const [dispute] = await tx.$queryRaw<Locked[]>`
        SELECT "id", "status", "openedAt", "shopAnsweredAt", "shopProposedResolvedAt", "itemIds" FROM "Dispute"
        WHERE "orderId" = ${order.id}::uuid ORDER BY "openedAt" DESC, "id" DESC LIMIT 1 FOR UPDATE`;
      if (!dispute) throw disputeNotFound();
      if (!(OPEN_STATUSES as readonly string[]).includes(dispute.status)) throw disputeClosed();
      return step(tx, order, dispute);
    });
    await deliver(sent);
    return party === 'READER' ? this.readerView(userId, ref, now) : this.shopView(userId, ref, now);
  }

  /** The shop wrote: its first answer stops the 48 h clock (OPEN → SHOP_ANSWERED); the reader is told. */
  private async shopAnswered(tx: Prisma.TransactionClient, order: DisputeOrder, dispute: Locked, now: Date): Promise<QueuedNotification[]> {
    await tx.dispute.update({
      where: { id: dispute.id },
      data: { shopAnsweredAt: dispute.shopAnsweredAt ?? now, ...(dispute.status === 'OPEN' ? { status: 'SHOP_ANSWERED' } : {}) },
    });
    return this.tellReader(tx, order, dispute.id, now);
  }

  /**
   * `DISPUTE_ANSWERED` to the reader, at most once per dispute every `readerNoticeHours` (review
   * 09-04 P2: one WhatsApp per shop write was spam and a Meta cost); the refund, the outcome, always tells.
   */
  private async tellReader(tx: Prisma.TransactionClient, order: DisputeOrder, disputeId: string, now: Date, { always = false } = {}): Promise<QueuedNotification[]> {
    const ref = { type: DISPUTE_REF, id: disputeId };
    if (!always) {
      const last = await this.notifications.lastAskedAt(tx, order.buyerId, 'DISPUTE_ANSWERED', ref);
      if (last && now.getTime() - last.getTime() < DISPUTE_RULES.readerNoticeHours * HOUR) return [];
    }
    return [await this.notifications.notify(tx, { userId: order.buyerId, kind: 'DISPUTE_ANSWERED', ref, at: now })];
  }

  /** → ESCALATED (unless `update` is false: the row was created so), one thread step and one journal line. */
  private async escalateIn(tx: Prisma.TransactionClient, disputeId: string, orderId: string, by: DisputeEscalatedBy, userId: string | null, now: Date, update = true): Promise<void> {
    if (update) await tx.dispute.update({ where: { id: disputeId }, data: { status: 'ESCALATED', escalatedBy: by, escalatedAt: now } });
    await this.entry(tx, disputeId, { authorId: userId, side: by === 'SYSTEM' ? 'SYSTEM' : by, kind: 'ESCALATED', at: now });
    await this.audit.record(tx, { actorId: userId ?? SYSTEM_ACTOR_ID, action: 'DISPUTE_ESCALATED', subjectType: 'Order', subjectId: orderId, after: { disputeId, escalatedBy: by } });
  }

  private async entry(
    tx: Prisma.TransactionClient,
    disputeId: string,
    step: { authorId: string | null; side: DisputeSide; kind: DisputeEntryKind; text?: string; disagreeReason?: DisputeDisagreeReason; itemIds?: string[]; at: Date },
    photos: Array<{ uploadId: string; url: string }> = [],
  ): Promise<void> {
    await tx.disputeMessage.create({
      data: {
        disputeId,
        authorId: step.authorId,
        side: step.side,
        kind: step.kind,
        text: step.text === undefined ? null : tidyDisputeText(step.text),
        disagreeReason: step.disagreeReason ?? null,
        itemIds: step.itemIds ?? [],
        createdAt: step.at,
        photos: { create: photos.map((photo, position) => ({ uploadId: photo.uploadId, url: photo.url, position })) },
      },
    });
  }

  /** Whose upload a party's photo must be: the reader's own, or the order's shop's. */
  private photoOwner(party: Party, userId: string, order: DisputeOrder): DisputePhotoOwner {
    return party === 'READER' ? { userId } : { storeId: order.storeId };
  }

  /**
   * A reader's photo is taken after the handover (or, for a parcel never handed over, after the shop
   * committed to it): a photo of the books from before they were handed over is no proof. A shop's
   * photo may show the parcel as it was prepared: from the acceptance on.
   */
  private photosSince(order: DisputeOrder, party: Party = 'READER'): Date {
    if (party === 'SHOP') return committedAt(order) ?? new Date(0);
    return order.handedOverAt ?? committedAt(order) ?? new Date(0);
  }

  private async orderOfDispute(disputeId: string): Promise<DisputeOrder | null> {
    const dispute = await this.prisma.dispute.findUnique({ where: { id: disputeId }, select: { orderId: true } });
    return dispute ? disputeOrderById(this.prisma, dispute.orderId) : null;
  }

  private async view(order: DisputeOrder, party: Party, now: Date): Promise<DisputeView> {
    const dispute: DisputeRow | null = await this.prisma.dispute.findFirst({ where: { orderId: order.id }, orderBy: [{ openedAt: 'desc' }, { id: 'desc' }], select: DISPUTE_SELECT });
    const open = dispute !== null && (OPEN_STATUSES as readonly string[]).includes(dispute.status);
    const settled = party === 'READER' && !open && (await this.prisma.dispute.count({ where: { orderId: order.id, ...SETTLED_FOR_GOOD } })) > 0;
    const copies = party === 'SHOP' ? await copyPhotoUrls(this.prisma, order.items.flatMap((item) => (item.listingId ? [item.listingId] : []))) : new Map<string, string[]>();
    return {
      orderRef: order.ref,
      storeName: order.storeName,
      openable: party === 'READER' && !open && !settled ? openableReasons(order, now) : [],
      items: order.items.map((item) => ({
        id: item.id,
        title: item.title,
        language: item.language,
        author: item.author,
        quantity: item.quantity,
        unitPriceXaf: item.unitPriceXaf,
        photoUrl: item.photoUrl,
        pickedAt: party === 'SHOP' ? item.pickedAt : null,
        copyPhotos: party === 'SHOP' && item.listingId ? (copies.get(item.listingId) ?? []) : [],
      })),
      dispute: dispute && {
        id: dispute.id,
        reason: dispute.reason,
        status: dispute.status,
        itemIds: dispute.itemIds,
        outcome: dispute.outcome,
        refundItemIds: dispute.refundItemIds,
        outcomeBy: dispute.outcomeBy,
        escalatedBy: dispute.escalatedBy,
        openedAt: dispute.openedAt,
        shopAnsweredAt: dispute.shopAnsweredAt,
        shopProposedResolvedAt: dispute.shopProposedResolvedAt,
        resolvedAt: dispute.resolvedAt,
        escalatedAt: dispute.escalatedAt,
        decidedAt: dispute.decidedAt,
        decisionReason: dispute.decisionReason,
        escalatesFrom: new Date(dispute.openedAt.getTime() + DISPUTE_RULES.escalateAfterHours * HOUR),
        canEscalate: (dispute.status === 'OPEN' || dispute.status === 'SHOP_ANSWERED') && canEscalate(dispute, now),
        entries: dispute.messages.map((entry) => ({
          id: entry.id,
          side: entry.side,
          kind: entry.kind,
          text: entry.text,
          disagreeReason: entry.disagreeReason,
          itemIds: entry.itemIds,
          photos: entry.photos.map((photo) => photo.url),
          createdAt: entry.createdAt,
          mine: entry.side === party,
          authorDeleted: entry.authorId === null && (entry.side === 'READER' || entry.side === 'SHOP'),
        })),
      },
    };
  }
}

const alreadyOpen = () => new ApiError(HttpStatus.CONFLICT, 'DISPUTE_ALREADY_OPEN', 'Un litige est déjà ouvert sur cette commande.');
const alreadySettled = () =>
  new ApiError(HttpStatus.CONFLICT, 'DISPUTE_ALREADY_SETTLED', 'Cette commande a déjà été remboursée ou tranchée par Binah Shelf : aucun nouveau litige n’est possible.');

/**
 * A dispute that closes the order to new ones (review 09-04 P2): a refund the shop agreed to, or the
 * owner's decision (09-05). One refund per order, never two outcomes on the same books. A settlement
 * without refund (NO_REFUND) leaves the window to the reader: another souci may still be said.
 */
export const SETTLED_FOR_GOOD = {
  OR: [{ status: 'DECIDED' }, { status: 'RESOLVED', outcome: { in: ['REFUND_ALL', 'REFUND_ITEMS'] } }],
} as const satisfies Prisma.DisputeWhereInput;

/** Two « Envoyer » at once: the partial unique index lets one through, the other is the 409 of the first check. */
function uniqueOpen(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') return false;
  // As Prisma names the constraint (driver adapter or not): the index, or its one field.
  const target = JSON.stringify(error.meta ?? {});
  return target.includes('Dispute_one_open_per_order') || target.includes('orderId');
}

async function deliver(sent: QueuedNotification[]): Promise<void> {
  for (const message of sent) await message.deliver();
}
