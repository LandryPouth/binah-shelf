import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { webLink } from '../common/mail/templates.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { DisputeStatus } from '../generated/prisma/enums.js';
import { copyPhotoUrls } from '../listings/public/index.js';
import { disputeOrderById, disputeOrderLabels, disputeOrderSteps } from '../orders/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type DecisionInput, decisionOf } from './dispute-decision.js';
import { disputeHistory } from './dispute-history.js';
import type { OwnerDisputeDto, OwnerDisputeListDto } from './owner-disputes.dto.js';

/** Queues `DISPUTE_DECIDED` for one party in `tx`, delivered once committed (`DisputesModule` registers it). */
export type DecidedHook = (tx: Prisma.TransactionClient, userId: string, disputeId: string, at: Date) => Promise<{ deliver(): Promise<unknown> }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The queue's rows at most (the guichet's other queues' cap). */
export const OWNER_QUEUE_MAX = 200;
/** A row's last message, at most this many characters. */
const EXCERPT = 140;

const notFound = () => new ApiError(HttpStatus.NOT_FOUND, 'DISPUTE_NOT_FOUND', 'Ce litige est introuvable.');
const alreadyDecided = () => new ApiError(HttpStatus.CONFLICT, 'DISPUTE_ALREADY_DECIDED', 'Ce litige est déjà tranché.');
const notEscalated = () => new ApiError(HttpStatus.CONFLICT, 'DISPUTE_NOT_ESCALATED', 'Ce litige n’a pas été transmis à Binah Shelf : la lectrice et la boutique le règlent encore.');
const ownOrder = () => new ApiError(HttpStatus.CONFLICT, 'OWN_ORDER', 'Vous êtes l’acheteur ou la boutique de cette commande : un autre administrateur tranche.');
const invalid = () => new ApiError(HttpStatus.BAD_REQUEST, 'DISPUTE_DECISION_INVALID', 'Cette décision ne tient pas : choisissez des livres du litige, et une issue qui va avec.');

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

/**
 * « Litiges » of the guichet (story 09-05): the disputes reader and shop did not settle — escalated by a
 * party, or by « Système » through 09-04's sweep — one read in full, and the owner's decision with a
 * reason, journaled (`DISPUTE_DECIDED`) and told to both parties. Only the admin controller calls it,
 * behind `@Roles('ADMIN')` and the second factor. Nothing here moves money: the decision is an
 * `outcome` with its `refundItemIds`, which epic 08 (08-07) executes through `disputes/public`.
 */
@Injectable()
export class OwnerDisputes {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private decided: DecidedHook | undefined;

  /** `DisputesModule` registers the parties' `DISPUTE_DECIDED` here at init (this module stays controller-free). */
  onDecided(hook: DecidedHook): void {
    this.decided = hook;
  }

  /** `GET /v1/admin/disputes`: the escalated disputes, oldest escalation first. */
  async list(): Promise<OwnerDisputeListDto> {
    const where = { status: 'ESCALATED' } as const satisfies Prisma.DisputeWhereInput;
    const [rows, total] = await Promise.all([
      this.prisma.dispute.findMany({
        where,
        orderBy: [{ escalatedAt: 'asc' }, { id: 'asc' }],
        take: OWNER_QUEUE_MAX,
        select: {
          id: true,
          orderId: true,
          reason: true,
          escalatedBy: true,
          openedAt: true,
          escalatedAt: true,
          messages: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1, select: { side: true, kind: true, text: true, createdAt: true } },
        },
      }),
      this.prisma.dispute.count({ where }),
    ]);
    const labels = await disputeOrderLabels(this.prisma, rows.map((row) => row.orderId));
    return {
      total,
      items: rows.flatMap((row) => {
        const label = labels.get(row.orderId);
        // An escalated row always holds both; the guard only keeps the types honest.
        if (!label || !row.escalatedBy || !row.escalatedAt) return [];
        const last = row.messages[0];
        return [
          {
            id: row.id,
            orderRef: label.ref,
            storeName: label.storeName,
            reason: row.reason,
            escalatedBy: row.escalatedBy,
            openedAt: row.openedAt,
            escalatedAt: row.escalatedAt,
            lastMessage: last ? { side: last.side, kind: last.kind, text: last.text === null ? null : Array.from(last.text).slice(0, EXCERPT).join(''), createdAt: last.createdAt } : null,
          },
        ];
      }),
    };
  }

  /** `GET /v1/admin/disputes/count`: the escalated disputes for the desk's sentence, counted, no row read. */
  async count(): Promise<{ total: number }> {
    return { total: await this.prisma.dispute.count({ where: { status: 'ESCALATED' } }) };
  }

  /** `GET /v1/admin/disputes/{id}`: any dispute by its id (escalated, decided, or still between the parties). */
  async read(id: string, now = new Date()): Promise<OwnerDisputeDto> {
    if (!UUID.test(id)) throw notFound();
    const view = await this.view(this.prisma, id.toLowerCase(), now);
    if (!view) throw notFound();
    return view;
  }

  /**
   * `POST /v1/admin/disputes/{id}/decision`: on an ESCALATED dispute only, under its row lock — DECIDED
   * with the outcome, its lines, `outcomeBy OWNER`, the reason and the side; one `DECIDED` thread step,
   * one `DISPUTE_DECIDED` journal line (before/after, the reason), `DISPUTE_DECIDED` queued for the
   * reader and the shop's owner and sent once committed. Nothing written when refused.
   */
  async decide(adminId: string, id: string, input: DecisionInput & { reason: string }, now = new Date()): Promise<OwnerDisputeDto> {
    if (!UUID.test(id)) throw notFound();
    const disputeId = id.toLowerCase();
    const tell = this.decided;
    if (!tell) throw new Error('OwnerDisputes: the decided hook is not registered (DisputesModule.onModuleInit)');
    const sent: Array<{ deliver(): Promise<unknown> }> = [];
    await this.prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<Array<{ id: string; orderId: string; status: DisputeStatus; itemIds: string[]; openedById: string | null }>>`
        SELECT "id", "orderId", "status", "itemIds", "openedById" FROM "Dispute" WHERE "id" = ${disputeId}::uuid FOR UPDATE`;
      if (!locked) throw notFound();
      if (locked.status === 'DECIDED') throw alreadyDecided();
      if (locked.status !== 'ESCALATED') throw notEscalated();
      const order = await disputeOrderById(tx, locked.orderId);
      if (!order) throw notFound();
      // Never one's own order, as buyer or as the shop (09-03's rule): someone else must judge it.
      if (order.buyerId === adminId || order.storeOwnerId === adminId) throw ownOrder();
      const decision = decisionOf(order.items.map((item) => item.id), locked.itemIds, input);
      if (!decision) throw invalid();

      await tx.dispute.update({
        where: { id: disputeId },
        data: {
          status: 'DECIDED',
          outcome: decision.outcome,
          refundItemIds: decision.refundItemIds,
          outcomeBy: 'OWNER',
          resolvedAt: now,
          decidedAt: now,
          decidedById: adminId,
          decisionReason: input.reason,
          decidedAgainst: decision.decidedAgainst,
          badFaith: decision.badFaith ?? false,
        },
      });
      await tx.disputeMessage.create({ data: { disputeId, authorId: adminId, side: 'OWNER', kind: 'DECIDED', itemIds: decision.refundItemIds, createdAt: now } });
      await this.audit.record(tx, {
        actorId: adminId,
        action: 'DISPUTE_DECIDED',
        subjectType: 'Order',
        subjectId: order.id,
        reason: input.reason,
        before: { disputeId, status: 'ESCALATED', outcome: null },
        after: { disputeId, status: 'DECIDED', outcome: decision.outcome, refundItemIds: decision.refundItemIds, decidedAgainst: decision.decidedAgainst, badFaith: decision.badFaith ?? false, orderRef: order.ref },
      });
      // Told: the reader unless their account is gone (the opener is detached by forgetAccount), the
      // shop's owner unless the shop is suspended (10-03) or has none (spec, edge cases).
      const reader = locked.openedById ? order.buyerId : null;
      const shop = order.storeStatus === 'SUSPENDED' ? null : order.storeOwnerId;
      for (const userId of [reader, shop]) if (userId) sent.push(await tell(tx, userId, disputeId, now));
    });
    for (const message of sent) await message.deliver();
    return this.read(disputeId, now);
  }

  /** `DISPUTE_DECIDED`: the ref and the recipient's own page (the reader's order, or the shop's parcel); never the reason. */
  async decidedMessage(disputeId: string, language: 'fr' | 'en', userId: string): Promise<string[] | null> {
    const dispute = await this.prisma.dispute.findUnique({ where: { id: disputeId }, select: { orderId: true } });
    const order = dispute ? await disputeOrderById(this.prisma, dispute.orderId) : null;
    if (!order) return null;
    return [order.ref, webLink(order.buyerId === userId ? `/orders/${order.ref}` : `/seller/orders/${order.ref}`, language)];
  }

  private async view(db: Prisma.TransactionClient, id: string, now: Date): Promise<OwnerDisputeDto | null> {
    const dispute = await db.dispute.findUnique({
      where: { id },
      select: {
        id: true,
        orderId: true,
        openedById: true,
        reason: true,
        status: true,
        itemIds: true,
        outcome: true,
        refundItemIds: true,
        escalatedBy: true,
        openedAt: true,
        escalatedAt: true,
        decidedAt: true,
        decisionReason: true,
        decidedAgainst: true,
        badFaith: true,
        messages: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: ENTRY_SELECT },
      },
    });
    if (!dispute) return null;
    const [order, steps] = await Promise.all([disputeOrderById(db, dispute.orderId), disputeOrderSteps(db, dispute.orderId)]);
    if (!order || !steps) return null;
    const copies = await copyPhotoUrls(db, order.items.flatMap((item) => (item.listingId ? [item.listingId] : [])));
    return {
      id: dispute.id,
      orderRef: order.ref,
      storeName: order.storeName,
      readerName: dispute.openedById ? steps.buyerName : null,
      order: {
        status: order.status,
        createdAt: steps.createdAt,
        paidAt: steps.paidAt,
        acceptedAt: steps.acceptedAt,
        readyAt: steps.readyAt,
        handedOverAt: steps.handedOverAt,
        handedOverByAdmin: steps.handedOverByAdmin,
      },
      reason: dispute.reason,
      status: dispute.status,
      itemIds: dispute.itemIds,
      outcome: dispute.outcome,
      refundItemIds: dispute.refundItemIds,
      escalatedBy: dispute.escalatedBy,
      openedAt: dispute.openedAt,
      escalatedAt: dispute.escalatedAt,
      decidedAt: dispute.decidedAt,
      decisionReason: dispute.decisionReason,
      decidedAgainst: dispute.decidedAgainst,
      badFaith: dispute.badFaith,
      items: order.items.map((item) => ({
        id: item.id,
        title: item.title,
        language: item.language,
        author: item.author,
        quantity: item.quantity,
        unitPriceXaf: item.unitPriceXaf,
        photoUrl: item.photoUrl,
        pickedAt: item.pickedAt,
        copyPhotos: item.listingId ? (copies.get(item.listingId) ?? []) : [],
      })),
      entries: dispute.messages.map((entry) => ({
        id: entry.id,
        side: entry.side,
        kind: entry.kind,
        text: entry.text,
        disagreeReason: entry.disagreeReason,
        itemIds: entry.itemIds,
        photos: entry.photos.map((photo) => photo.url),
        createdAt: entry.createdAt,
        mine: entry.side === 'OWNER',
        authorDeleted: entry.authorId === null && (entry.side === 'READER' || entry.side === 'SHOP'),
      })),
      history: await disputeHistory(db, { readerId: dispute.openedById, storeId: order.storeId }, now),
    };
  }
}
