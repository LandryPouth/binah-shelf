import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { formatPrice } from '../common/format.js';
import { Prisma } from '../generated/prisma/client.js';
import { lockActiveAccount } from '../identity/public/index.js';
import { NotificationsService, type QueuedNotification } from '../notifications/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedShop } from '../shops/public/index.js';
import { ANSWER_REF } from './request-rules.js';
import type { RequestAnswerDto, SellerRequestDto } from './requests.dto.js';

/** The most requests a shop's list shows (newest first). */
const LIST_MAX = 100;

export const requestNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'REQUEST_NOT_FOUND', 'Cette demande est introuvable.');
const alreadyAnswered = () => new ApiError(HttpStatus.CONFLICT, 'ALREADY_ANSWERED', 'Votre boutique a déjà répondu à cette demande.');

const isAnswerClash = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/**
 * The shop's side (story 11-01): the open requests of its own city, never the reader, and its one
 * « Je l'ai » per request. Keyed on the caller's approved shop (`ownApprovedShop`), never a shop id
 * from the request. The answer and the reader's notification commit together; the message goes
 * out after the commit and never fails the answer.
 */
@Injectable()
export class SellerRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(ownerId: string, now = new Date()): Promise<SellerRequestDto[]> {
    const shop = await ownApprovedShop(this.prisma, ownerId);
    const rows = await this.prisma.bookRequest.findMany({
      where: { city: shop.city, status: 'OPEN', expiresAt: { gt: now }, hiddenAt: null },
      orderBy: { createdAt: 'desc' },
      take: LIST_MAX,
      select: { id: true, title: true, city: true, createdAt: true, answers: { where: { storeId: shop.id }, select: { priceXaf: true } } },
    });
    return rows.map((row) => ({ id: row.id, title: row.title, city: row.city, createdAt: row.createdAt.toISOString(), answeredByMe: row.answers.length > 0, myPriceXaf: row.answers[0]?.priceXaf ?? null }));
  }

  async answer(ownerId: string, requestId: string, priceXaf: number, now = new Date()): Promise<RequestAnswerDto> {
    let answered: { dto: RequestAnswerDto; queued: QueuedNotification };
    try {
      answered = await this.prisma.$transaction(async (tx) => {
        const shop = await ownApprovedShop(tx, ownerId);
        // The reader's account first, as their deletion locks it before its hooks (review 11-01
        // round 2): a deletion under way makes the answer wait, then 404; one that starts later
        // waits for the answer, and its hooks remove the answer and its notification.
        const owner = await tx.bookRequest.findUnique({ where: { id: requestId }, select: { userId: true } });
        if (!owner || !(await lockActiveAccount(tx, owner.userId))) throw requestNotFound();
        const [request] = await tx.$queryRaw<Array<{ userId: string }>>(Prisma.sql`
          SELECT r."userId" FROM "BookRequest" r
          WHERE r."id" = ${requestId}::uuid AND r."city" = ${shop.city}::"City" AND r."status" = 'OPEN'
            AND r."expiresAt" > (${now.toISOString()}::timestamptz AT TIME ZONE 'UTC') AND r."hiddenAt" IS NULL
          FOR SHARE`);
        if (!request) throw requestNotFound();
        const answer = await tx.requestAnswer.create({ data: { requestId, storeId: shop.id, priceXaf }, select: { id: true, createdAt: true } });
        const queued = await this.notifications.notify(tx, { userId: request.userId, kind: 'REQUEST_ANSWERED', ref: { type: ANSWER_REF, id: answer.id } });
        return { dto: { shopName: shop.name, priceXaf, answeredAt: answer.createdAt.toISOString() }, queued };
      });
    } catch (error) {
      if (isAnswerClash(error)) throw alreadyAnswered();
      throw error;
    }
    // After the commit, without waiting: the shop's answer never waits on WhatsApp.
    void answered.queued.deliver();
    return answered.dto;
  }

  /**
   * What the reader's message says (`request_answered`), in their language: the shop, its price
   * and the title asked for; null once the answer is gone, or once its shop is no longer approved
   * (« Mes demandes » hides it then too, review 11-01), or once the owner hid the request (11-04).
   */
  async answerMessage(answerId: string, language: 'fr' | 'en'): Promise<string[] | null> {
    const answer = await this.prisma.requestAnswer.findUnique({
      where: { id: answerId },
      select: { priceXaf: true, store: { select: { name: true, status: true } }, request: { select: { title: true, hiddenAt: true } } },
    });
    // A request the owner hid meanwhile is not spoken of, even by a message queued before (11-04).
    if (!answer || answer.store.status !== 'APPROVED' || answer.request.hiddenAt) return null;
    return [answer.store.name, formatPrice(language, answer.priceXaf), answer.request.title];
  }
}
