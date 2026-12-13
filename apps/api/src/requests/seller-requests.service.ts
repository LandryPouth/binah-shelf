import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { formatPrice } from '../common/format.js';
import { Prisma } from '../generated/prisma/client.js';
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
      where: { city: shop.city, status: 'OPEN', expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
      take: LIST_MAX,
      select: { id: true, title: true, city: true, createdAt: true, answers: { where: { storeId: shop.id }, select: { id: true } } },
    });
    return rows.map((row) => ({ id: row.id, title: row.title, city: row.city, createdAt: row.createdAt.toISOString(), answeredByMe: row.answers.length > 0 }));
  }

  async answer(ownerId: string, requestId: string, priceXaf: number): Promise<RequestAnswerDto> {
    let answered: { dto: RequestAnswerDto; queued: QueuedNotification };
    try {
      answered = await this.prisma.$transaction(async (tx) => {
        const shop = await ownApprovedShop(tx, ownerId);
        // Held while answering: the reader's deletion (which removes the request) waits for it.
        const [request] = await tx.$queryRaw<Array<{ userId: string }>>(Prisma.sql`
          SELECT r."userId" FROM "BookRequest" r
          WHERE r."id" = ${requestId}::uuid AND r."city" = ${shop.city}::"City" AND r."status" = 'OPEN' AND r."expiresAt" > now()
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
   * (« Mes demandes » hides it then too, review 11-01).
   */
  async answerMessage(answerId: string, language: 'fr' | 'en'): Promise<string[] | null> {
    const answer = await this.prisma.requestAnswer.findUnique({
      where: { id: answerId },
      select: { priceXaf: true, store: { select: { name: true, status: true } }, request: { select: { title: true } } },
    });
    if (!answer || answer.store.status !== 'APPROVED') return null;
    return [answer.store.name, formatPrice(language, answer.priceXaf), answer.request.title];
  }
}
