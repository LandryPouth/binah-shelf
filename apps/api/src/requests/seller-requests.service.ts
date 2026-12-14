import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import { bookIdOfSlug, inStockOffersOf } from '../catalog/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { formatPrice } from '../common/format.js';
import { Prisma } from '../generated/prisma/client.js';
import type { City } from '../generated/prisma/enums.js';
import { lockActiveAccount } from '../identity/public/index.js';
import { everListedBy } from '../listings/public/index.js';
import { NotificationsService, type QueuedNotification } from '../notifications/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedShop } from '../shops/public/index.js';
import { type AcceptedCondition, ANSWER_REF, ANSWER_WORDS, conditionFits, type SellerTab, suggestedPrice } from './request-rules.js';
import type { AnswerRequestDto, RequestAnswerDto, SellerRequestCountsDto, SellerRequestDto } from './requests.dto.js';

/** The most requests a shop's tab shows (most wanted first). */
const LIST_MAX = 100;
/** The journal's name for a shop's « Signaler » (story 11-05): the owner reads it in the journal. */
export const REQUEST_REPORTED = 'REQUEST_REPORTED';

export const requestNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'REQUEST_NOT_FOUND', 'Cette demande est introuvable.');
const alreadyAnswered = () => new ApiError(HttpStatus.CONFLICT, 'ALREADY_ANSWERED', 'Votre boutique a déjà répondu à cette demande.');
const conditionNotAccepted = () =>
  new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'CONDITION_NOT_ACCEPTED', 'Le lecteur n’accepte pas cet état : choisissez l’état d’un exemplaire qu’il accepte.');
const bookNotFound = () => new ApiError(HttpStatus.BAD_REQUEST, 'BOOK_NOT_FOUND', 'Ce livre est introuvable.');

const isAnswerClash = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/** What a shop may see and answer: its city, open, not past its 60 days, not hidden by the owner. */
const visibleTo = (city: Prisma.BookRequestWhereInput['city'], now: Date) =>
  ({ city, status: 'OPEN', expiresAt: { gt: now }, hiddenAt: null }) satisfies Prisma.BookRequestWhereInput;

/** Each tab's filter over the visible requests (story 11-05). */
function tabFilter(tab: SellerTab, storeId: string): Prisma.BookRequestWhereInput {
  switch (tab) {
    case 'mine-shelves':
      return { book: everListedBy(storeId) };
    case 'school':
      return { school: true };
    case 'answered':
      return { answers: { some: { storeId } } };
    default:
      return {};
  }
}

/**
 * The shop's side (stories 11-01 and 11-05): the open requests of its own city, never the reader,
 * in four tabs, and its one « Je l'ai » per request (condition, price, availability). Keyed on
 * the caller's approved shop (`ownApprovedShop`), never a shop id from the request. The answer and
 * the reader's notification commit together; the message goes out after the commit and never
 * fails the answer.
 */
@Injectable()
export class SellerRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  /**
   * The tab `tab` and the four counts. Opening « Demandes » is the shop's visit: the navigation's
   * count starts again from now (`freshCount`).
   */
  async list(ownerId: string, tab: SellerTab = 'popular', now = new Date()): Promise<{ items: SellerRequestDto[]; counts: SellerRequestCountsDto; city: City }> {
    const shop = await ownApprovedShop(this.prisma, ownerId);
    const visible = visibleTo(shop.city, now);
    const count = (filter: SellerTab) => this.prisma.bookRequest.count({ where: { ...visible, ...tabFilter(filter, shop.id) } });
    const [rows, popular, mineShelves, school, answered] = await Promise.all([
      this.prisma.bookRequest.findMany({
        where: { ...visible, ...tabFilter(tab, shop.id) },
        orderBy: [{ supportCount: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
        take: LIST_MAX,
        select: {
          id: true,
          title: true,
          author: true,
          details: true,
          city: true,
          createdAt: true,
          supportCount: true,
          budgetXaf: true,
          acceptedCondition: true,
          school: true,
          book: { select: { id: true, slug: true, title: true, author: true } },
          answers: {
            where: { storeId: shop.id },
            select: { priceXaf: true, condition: true, availability: true, createdAt: true, book: { select: { id: true, slug: true, title: true, author: true } } },
          },
        },
      }),
      count('popular'),
      count('mine-shelves'),
      count('school'),
      count('answered'),
    ]);
    const ids = rows.map((row) => row.id);
    const shelved = new Set(
      ids.length ? (await this.prisma.bookRequest.findMany({ where: { id: { in: ids }, book: everListedBy(shop.id) }, select: { id: true } })).map((row) => row.id) : [],
    );
    const reported = await this.audit.recordedBy(ownerId, REQUEST_REPORTED, 'BookRequest', ids);
    const bookIds = [...new Set(rows.flatMap((row) => (row.book ? [row.book.id] : [])))];
    const offerPrices = new Map(
      await Promise.all(bookIds.map(async (bookId) => [bookId, (await inStockOffersOf(this.prisma, bookId)).map((offer) => offer.priceXaf)] as const)),
    );
    await this.prisma.requestVisit.upsert({ where: { storeId: shop.id }, create: { storeId: shop.id, seenAt: now }, update: { seenAt: now } });
    const items = rows.map((row): SellerRequestDto => {
      const mine = row.answers[0] ?? null;
      const book = row.book ?? mine?.book ?? null;
      return {
        id: row.id,
        title: row.title,
        author: row.author,
        details: row.details,
        city: row.city,
        createdAt: row.createdAt.toISOString(),
        readers: row.supportCount + 1,
        budgetXaf: row.budgetXaf,
        acceptedCondition: row.acceptedCondition,
        school: row.school,
        onMyShelves: shelved.has(row.id),
        suggestedPriceXaf: suggestedPrice(row.book ? (offerPrices.get(row.book.id) ?? []) : [], row.budgetXaf),
        book: book && { slug: book.slug, title: book.title, author: book.author },
        answeredByMe: mine !== null,
        reportedByMe: reported.has(row.id),
        myPriceXaf: mine?.priceXaf ?? null,
        myAnswer: mine && { priceXaf: mine.priceXaf, condition: mine.condition, availability: mine.availability, answeredAt: mine.createdAt.toISOString() },
      };
    });
    return { items, counts: { popular, mineShelves, school, answered }, city: shop.city };
  }

  /**
   * « Demandes » in the seller navigation: the city's open requests posted since the shop last
   * opened « Demandes » (every open one before its first visit), the ones it answered left out.
   */
  async freshCount(ownerId: string, now = new Date()): Promise<number> {
    const shop = await ownApprovedShop(this.prisma, ownerId);
    const visit = await this.prisma.requestVisit.findUnique({ where: { storeId: shop.id }, select: { seenAt: true } });
    return this.prisma.bookRequest.count({
      where: { ...visibleTo(shop.city, now), ...(visit && { createdAt: { gt: visit.seenAt } }), answers: { none: { storeId: shop.id } } },
    });
  }

  async answer(ownerId: string, requestId: string, dto: AnswerRequestDto, now = new Date()): Promise<RequestAnswerDto> {
    let answered: { dto: RequestAnswerDto; queued: QueuedNotification };
    try {
      answered = await this.prisma.$transaction(async (tx) => {
        const shop = await ownApprovedShop(tx, ownerId);
        // The reader's account first, as their deletion locks it before its hooks (review 11-01
        // round 2): a deletion under way makes the answer wait, then 404; one that starts later
        // waits for the answer, and its hooks remove the answer and its notification.
        const owner = await tx.bookRequest.findUnique({ where: { id: requestId }, select: { userId: true } });
        if (!owner || !(await lockActiveAccount(tx, owner.userId))) throw requestNotFound();
        // FOR NO KEY UPDATE: the answer may link the request to a book (story 11-05).
        const [request] = await tx.$queryRaw<Array<{ userId: string; acceptedCondition: AcceptedCondition; budgetXaf: number | null; bookId: string | null }>>(Prisma.sql`
          SELECT r."userId", r."acceptedCondition"::text AS "acceptedCondition", r."budgetXaf", r."bookId" FROM "BookRequest" r
          WHERE r."id" = ${requestId}::uuid AND r."city" = ${shop.city}::"City" AND r."status" = 'OPEN'
            AND r."expiresAt" > (${now.toISOString()}::timestamptz AT TIME ZONE 'UTC') AND r."hiddenAt" IS NULL
          FOR NO KEY UPDATE`);
        if (!request) throw requestNotFound();
        if (!conditionFits(request.acceptedCondition, dto.condition)) throw conditionNotAccepted();
        const bookId = dto.bookSlug ? await bookIdOfSlug(tx, dto.bookSlug) : null;
        if (dto.bookSlug && !bookId) throw bookNotFound();
        const answer = await tx.requestAnswer.create({
          data: { requestId, storeId: shop.id, priceXaf: dto.priceXaf, condition: dto.condition, availability: dto.availability, bookId },
          select: { id: true, createdAt: true },
        });
        // An unlinked request takes the shop's book: 11-04's sweep then marks it found once a shop of its city has it in stock.
        if (bookId && request.bookId === null) await tx.bookRequest.update({ where: { id: requestId }, data: { bookId } });
        const queued = await this.notifications.notify(tx, { userId: request.userId, kind: 'REQUEST_ANSWERED', ref: { type: ANSWER_REF, id: answer.id } });
        return {
          dto: {
            shopName: shop.name,
            priceXaf: dto.priceXaf,
            answeredAt: answer.createdAt.toISOString(),
            condition: dto.condition,
            availability: dto.availability,
            overBudget: request.budgetXaf !== null && dto.priceXaf > request.budgetXaf,
          },
          queued,
        };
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
   * « Signaler » (story 11-05, owner decision 7): a journal line the owner reads, as the callback
   * requests are (journal lines, no table), never a hiding: only the owner hides a request. One
   * line per shop and request, however often it reports it. Visible to the shop only: else 404.
   */
  async report(ownerId: string, requestId: string, now = new Date()): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const shop = await ownApprovedShop(tx, ownerId, { lock: 'update' });
      const request = await tx.bookRequest.findFirst({ where: { id: requestId, ...visibleTo(shop.city, now) }, select: { title: true } });
      if (!request) throw requestNotFound();
      // The shop's lock (`ownApprovedShop`, `update`) serializes two taps: one line.
      await this.audit.recordOnce(tx, {
        actorId: ownerId,
        action: REQUEST_REPORTED,
        subjectType: 'BookRequest',
        subjectId: requestId,
        after: { title: request.title, shopId: shop.id, shopName: shop.name },
      });
    });
  }

  /**
   * What the reader's message says (`request_answered`), in their language: the shop, its price,
   * the title asked for, then (story 11-05) the copy's condition and when it can be had; null once
   * the answer is gone, or once its shop is no longer approved (« Mes demandes » hides it then too,
   * review 11-01), or once the owner hid the request (11-04). An answer of 11-01, with neither,
   * says « — » for both.
   */
  async answerMessage(answerId: string, language: 'fr' | 'en'): Promise<string[] | null> {
    const answer = await this.prisma.requestAnswer.findUnique({
      where: { id: answerId },
      select: { priceXaf: true, condition: true, availability: true, store: { select: { name: true, status: true } }, request: { select: { title: true, hiddenAt: true } } },
    });
    // A request the owner hid meanwhile is not spoken of, even by a message queued before (11-04).
    if (!answer || answer.store.status !== 'APPROVED' || answer.request.hiddenAt) return null;
    const words = ANSWER_WORDS[language];
    return [
      answer.store.name,
      formatPrice(language, answer.priceXaf),
      answer.request.title,
      answer.condition ? words.condition[answer.condition] : '—',
      answer.availability ? words.availability[answer.availability] : '—',
    ];
  }
}
