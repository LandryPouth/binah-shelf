import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/public/index.js';
import { ApiError } from '../../common/errors/api-error.js';
import { firstNameAndInitial } from '../../common/first-name-and-initial.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { OrderStatus, RatingSide, RatingTag } from '../../generated/prisma/enums.js';
import { accountAuthors, lockActiveAccount } from '../../identity/public/index.js';
import { disputeOrder, type DisputeOrder } from '../../orders/public/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ownApprovedOrSuspendedShop, ownApprovedShop } from '../../shops/public/index.js';
import { publishesAt, ratingOpen, ratingWindowEnd, tidyRatingText } from './rating-rules.js';
import type { OrderRatingDto } from './ratings.dto.js';

/** The first key of the advisory lock of an order's ratings (two-key form): no other `*_LOCK_CLASS` may share it. */
export const RATING_LOCK_CLASS = 822;
export const RATING_HIDDEN = 'RATING_HIDDEN';

/** An order that was paid: before that there is nothing to rate, and the shop does not even see it. */
const PAID: readonly OrderStatus[] = ['PAID', 'ACCEPTED', 'READY_FOR_HANDOVER', 'HANDED_OVER'];

const orderNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'ORDER_NOT_FOUND', 'Cette commande est introuvable.');
const accountGone = () => new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Vous devez être connecté.');
const ownShopRefused = () => new ApiError(HttpStatus.CONFLICT, 'RATING_OWN_SHOP', 'C’est votre boutique : vous ne pouvez pas la noter.');
const windowClosed = () => new ApiError(HttpStatus.CONFLICT, 'RATING_WINDOW_CLOSED', 'Le délai pour donner un avis est passé.');
const alreadySent = () => new ApiError(HttpStatus.CONFLICT, 'RATING_ALREADY_SENT', 'Votre avis est déjà envoyé.');
const alreadyAnswered = () => new ApiError(HttpStatus.CONFLICT, 'RATING_ALREADY_ANSWERED', 'Vous avez déjà répondu à cet avis.');
export const ratingNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'RATING_NOT_FOUND', 'Cet avis n’est plus disponible.');

export type ShopRatingInput = { stars: number; tags: RatingTag[]; comment?: string };
type Values = { stars: number | null; tags: RatingTag[]; comment: string | null };

/** A comment anyone may read at `now`: a reader's, published, not hidden. */
const publicComment = (now: Date) => ({ side: 'READER', comment: { not: null }, publishAt: { lte: now }, hiddenAt: null }) satisfies Prisma.RatingWhereInput;

/**
 * The blind ratings (story 18-04): each side of a handed-over order rates once within 7 days, and
 * neither reads the other's before publication (`publishAt`, written with the row: no job). The
 * reader's side is the order's buyer, the shop's the owner of the order's shop; anyone else gets the
 * 404 of an unknown order. Writes `Rating` only (`rating-writes.spec.ts`).
 */
@Injectable()
export class RatingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---- The reader --------------------------------------------------------------------------

  /** `GET /v1/orders/{ref}/rating`. */
  async readerView(userId: string, ref: string): Promise<OrderRatingDto> {
    const order = await disputeOrder(this.prisma, ref);
    if (!order || order.buyerId !== userId || !PAID.includes(order.status)) throw orderNotFound();
    const name = (await accountAuthors(this.prisma, [userId])).get(userId);
    return this.view(order, 'READER', name && !name.deleted ? firstNameAndInitial(name.name) : null);
  }

  /** `POST /v1/orders/{ref}/rating`: the reader rates the shop. */
  async rateShop(userId: string, ref: string, input: ShopRatingInput): Promise<OrderRatingDto> {
    await this.send(async (tx) => {
      if (!(await lockActiveAccount(tx, userId))) throw accountGone();
      const order = await disputeOrder(tx, ref);
      if (!order || order.buyerId !== userId || !PAID.includes(order.status)) throw orderNotFound();
      await this.insert(tx, order, 'READER', { stars: input.stars, tags: input.tags, comment: input.comment ? tidyRatingText(input.comment) : null });
    });
    return this.readerView(userId, ref);
  }

  // ---- The shop ----------------------------------------------------------------------------

  /** `GET /v1/seller/orders/{ref}/rating` (a suspended shop still reads). */
  async shopView(userId: string, ref: string): Promise<OrderRatingDto> {
    const shop = await ownApprovedOrSuspendedShop(this.prisma, userId);
    const order = await disputeOrder(this.prisma, ref);
    if (!order || order.storeId !== shop.id || !PAID.includes(order.status)) throw orderNotFound();
    return this.view(order, 'SHOP', null);
  }

  /** `POST /v1/seller/orders/{ref}/rating`: the shop rates the reader. The shop's row first, then the buyer's, as a deletion takes them. */
  async rateReader(userId: string, ref: string, tags: RatingTag[]): Promise<OrderRatingDto> {
    await this.send(async (tx) => {
      if (!(await lockActiveAccount(tx, userId))) throw accountGone();
      const shop = await ownApprovedShop(tx, userId);
      const order = await disputeOrder(tx, ref);
      if (!order || order.storeId !== shop.id || !PAID.includes(order.status)) throw orderNotFound();
      // A reader who is gone has nothing left to be told: as a window closed.
      if (!(await lockActiveAccount(tx, order.buyerId))) throw windowClosed();
      await this.insert(tx, order, 'SHOP', { stars: null, tags, comment: null });
    });
    return this.shopView(userId, ref);
  }

  /** The shop's one answer to a published comment: a conditional update, so of two at once one wins. */
  async reply(userId: string, id: string, text: string): Promise<{ storeId: string }> {
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockActiveAccount(tx, userId))) throw accountGone();
      const shop = await ownApprovedShop(tx, userId);
      const now = new Date();
      const comment = { id, storeId: shop.id, ...publicComment(now) };
      const { count } = await tx.rating.updateMany({ where: { ...comment, reply: null }, data: { reply: tidyRatingText(text), repliedAt: now } });
      if (count === 0) throw (await tx.rating.count({ where: comment })) ? alreadyAnswered() : ratingNotFound();
      return { storeId: shop.id };
    });
  }

  // ---- The owner and the deletion hook -----------------------------------------------------

  /** « Masquer »: the comment and its answer leave every public page, the stars stay; one journal line, once. */
  async hide(adminId: string, id: string, reason: string): Promise<{ id: string; hiddenAt: Date }> {
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const { count } = await tx.rating.updateMany({ where: { id, ...publicComment(now) }, data: { hiddenAt: now } });
      const row = await tx.rating.findFirst({ where: { id, side: 'READER', hiddenAt: { not: null } }, select: { storeId: true, hiddenAt: true } });
      if (!row?.hiddenAt) throw ratingNotFound();
      if (count > 0) await this.audit.record(tx, { actorId: adminId, action: RATING_HIDDEN, subjectType: 'Store', subjectId: row.storeId, reason, after: { ratingId: id } });
      return { id, hiddenAt: row.hiddenAt };
    });
  }

  /**
   * An account deleted: its ratings not public yet and every tag a shop gave it go; its published
   * ratings stay, signed « Compte supprimé ».
   */
  async forgetAccount(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.rating.deleteMany({ where: { readerId: userId, OR: [{ side: 'SHOP' }, { publishAt: { gt: new Date() } }] } });
  }

  // ---- Inside ------------------------------------------------------------------------------

  private async view(order: DisputeOrder, side: RatingSide, signature: string | null): Promise<OrderRatingDto> {
    const row = await this.prisma.rating.findUnique({ where: { orderId_side: { orderId: order.id, side } } });
    const now = new Date();
    const buyerGone = side === 'SHOP' && (await accountAuthors(this.prisma, [order.buyerId])).get(order.buyerId)?.deleted !== false;
    return {
      open: !row && !buyerGone && order.buyerId !== order.storeOwnerId && ratingOpen(order.handedOverAt, now),
      until: order.handedOverAt ? ratingWindowEnd(order.handedOverAt) : null,
      signature,
      mine: row
        ? {
            stars: row.stars,
            tags: row.tags,
            comment: row.comment,
            sentAt: row.createdAt,
            published: row.publishAt <= now,
            publishAt: row.publishAt,
            hidden: row.hiddenAt !== null,
            reply: row.hiddenAt ? null : row.reply,
          }
        : null,
    };
  }

  /** One rating's transaction; a second row of a side, however it got past the checks, is the same 409. */
  private async send(write: (tx: Prisma.TransactionClient) => Promise<void>): Promise<void> {
    try {
      await this.prisma.$transaction(write);
    } catch (error) {
      throw error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' ? alreadySent() : error;
    }
  }

  /**
   * The checks and the row, under the order's advisory lock: without it two ratings at the same
   * instant would each miss the other's row, and both would wait 7 days. The second one published
   * both at once.
   */
  private async insert(tx: Prisma.TransactionClient, order: DisputeOrder, side: RatingSide, values: Values): Promise<void> {
    if (order.buyerId === order.storeOwnerId) throw ownShopRefused();
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${RATING_LOCK_CLASS}::int, hashtext(${order.id}))`;
    const now = new Date();
    if (!order.handedOverAt || !ratingOpen(order.handedOverAt, now)) throw windowClosed();
    const sent = await tx.rating.findMany({ where: { orderId: order.id }, select: { side: true } });
    if (sent.some((row) => row.side === side)) throw alreadySent();
    const both = sent.length > 0;
    await tx.rating.create({
      data: {
        orderId: order.id,
        side,
        readerId: order.buyerId,
        storeId: order.storeId,
        ...values,
        createdAt: now,
        publishAt: both ? now : publishesAt(order.handedOverAt),
      },
    });
    if (both) await tx.rating.updateMany({ where: { orderId: order.id, publishAt: { gt: now } }, data: { publishAt: now } });
  }
}
