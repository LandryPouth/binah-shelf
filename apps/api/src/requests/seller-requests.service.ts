import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import { bookJoined, inStockOffersOf, isPrintingOfWork, isWork, sameWork } from '../catalog/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { formatPrice } from '../common/format.js';
import { Prisma } from '../generated/prisma/client.js';
import { lockActiveAccount } from '../identity/public/index.js';
import type { City } from '../generated/prisma/enums.js';
import type { AfterCommit, DraftForRequest, PublishedForRequest, RequestForDraft } from '../listings/public/index.js';
import { everListedAmong } from '../listings/public/index.js';
import { NotificationsService } from '../notifications/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedShop } from '../shops/public/index.js';
import { answersOfAnotherBook } from './answers-of-book.js';
import {
  type AcceptedCondition,
  ANSWER_WORDS,
  conditionFits,
  foundShownSince,
  offerFits,
  type SellerTab,
  suggestedPrice,
} from './request-rules.js';
import type {
  SellerRequestCountsDto,
  SellerRequestDto,
} from './requests.dto.js';
import { turnFound } from './request-sweeps.service.js';

/** The most requests a shop's tab shows (most wanted first). */
const LIST_MAX = 100;
/** The journal's name for a shop's « Signaler » (story 11-05): the owner reads it in the journal. */
export const REQUEST_REPORTED = 'REQUEST_REPORTED';

export const requestNotFound = () =>
  new ApiError(
    HttpStatus.NOT_FOUND,
    'REQUEST_NOT_FOUND',
    'Cette demande est introuvable.',
  );

/**
 * What a shop may see and answer: its city, not hidden by the owner, open and not past its 60 days,
 * or (story 11-09) found lately, as « Trouvés » shows it: another shop's copy found it, and a second
 * shop may still put its own on sale for the readers waiting, without a second message.
 */
const visibleTo = (city: Prisma.BookRequestWhereInput['city'], now: Date) =>
  ({
    city,
    hiddenAt: null,
    OR: [
      { status: 'OPEN', expiresAt: { gt: now } },
      { status: 'FOUND', foundAt: { gt: foundShownSince(now) } },
    ],
  }) satisfies Prisma.BookRequestWhereInput;

/** Each tab's filter over the visible requests (story 11-05). */
function tabFilter(tab: SellerTab, storeId: string, listed: string[]): Prisma.BookRequestWhereInput {
  switch (tab) {
    case 'mine-shelves':
      return { bookId: { in: listed } };
    case 'school':
      return { school: true };
    case 'answered':
      return { answers: { some: { storeId } } };
    default:
      return {};
  }
}

/**
 * The shop's side (stories 11-01, 11-05, 11-09): the open requests of its own city, never the
 * reader, in four tabs, with « Demandé N fois »; its « Je l'ai » is a copy it puts on sale through
 * the studio (`answerWithCopy`, run by the publish). Keyed on the caller's approved shop, never a
 * shop id from the request.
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
    // Of the books the city asks for, those the shop has had, under either title (story 15-14).
    const asked = await this.prisma.bookRequest.findMany({ where: { ...visible, bookId: { not: null } }, distinct: ['bookId'], select: { bookId: true } });
    const listed = await everListedAmong(this.prisma, shop.id, asked.map((row) => row.bookId!));
    const count = (filter: SellerTab) => this.prisma.bookRequest.count({ where: { ...visible, ...tabFilter(filter, shop.id, listed) } });
    const [rows, popular, mineShelves, school, answered] = await Promise.all([
      this.prisma.bookRequest.findMany({
        where: { ...visible, ...tabFilter(tab, shop.id, listed) },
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
          acceptedCondition: true,
          school: true,
          status: true,
          book: { select: { id: true, slug: true, title: true, author: true } },
          answers: {
            where: { storeId: shop.id },
            select: {
              id: true,
              bookId: true,
              priceXaf: true,
              condition: true,
              availability: true,
              copyId: true,
              copy: { select: { priceXaf: true, bookId: true } },
              createdAt: true,
              book: {
                select: { id: true, slug: true, title: true, author: true },
              },
            },
          },
        },
      }),
      count('popular'),
      count('mine-shelves'),
      count('school'),
      count('answered'),
    ]);
    const ids = rows.map((row) => row.id);
    const shelved = new Set(listed);
    const reported = await this.audit.recordedBy(ownerId, REQUEST_REPORTED, 'BookRequest', ids);
    const bookIds = [...new Set(rows.flatMap((row) => (row.book ? [row.book.id] : [])))];
    const offerPrices = new Map(
      await Promise.all(bookIds.map(async (bookId) => [bookId, (await inStockOffersOf(this.prisma, bookId)).map((offer) => offer.priceXaf)] as const)),
    );
    await this.prisma.requestVisit.upsert({ where: { storeId: shop.id }, create: { storeId: shop.id, seenAt: now }, update: { seenAt: now } });
    // Story 15-12: an answer that used a title separated since is not of the book asked for.
    const other = await answersOfAnotherBook(this.prisma, rows.map((row) => ({ bookId: row.book?.id ?? null, answers: row.answers })));
    const items = rows.map((row): SellerRequestDto => {
      const mine = row.answers.find((answer) => !other.has(answer.id)) ?? null;
      const book = row.book ?? mine?.book ?? null;
      return {
        id: row.id,
        title: row.title,
        author: row.author,
        details: row.details,
        city: row.city,
        createdAt: row.createdAt.toISOString(),
        readers: row.supportCount + 1,
        acceptedCondition: row.acceptedCondition,
        school: row.school,
        found: row.status === 'FOUND',
        onMyShelves: row.book !== null && shelved.has(row.book.id),
        suggestedPriceXaf: suggestedPrice(
          row.book ? (offerPrices.get(row.book.id) ?? []) : [],
        ),
        book: book && {
          slug: book.slug,
          title: book.title,
          author: book.author,
        },
        answeredByMe: mine !== null,
        reportedByMe: reported.has(row.id),
        myPriceXaf: mine?.priceXaf ?? null,
        myAnswer: mine && {
          // The copy's price as it is now (review 11-09 P3), as the reader sees it; the price recorded once the copy is gone.
          priceXaf: mine.copy?.priceXaf ?? mine.priceXaf,
          condition: mine.condition,
          availability: mine.availability,
          answeredAt: mine.createdAt.toISOString(),
          copyId: mine.copyId,
        },
      };
    });
    return { items, counts: { popular, mineShelves, school, answered }, city: shop.city };
  }

  /**
   * « Demandes » in the seller navigation: the city's open requests posted since the shop last
   * opened « Demandes » (every open one before its first visit), the ones it answered left out, and
   * the ones another shop's copy found already (review 11-09: a found request is no new demand).
   */
  async freshCount(ownerId: string, now = new Date()): Promise<number> {
    const shop = await ownApprovedShop(this.prisma, ownerId);
    const visit = await this.prisma.requestVisit.findUnique({ where: { storeId: shop.id }, select: { seenAt: true } });
    return this.prisma.bookRequest.count({
      where: { ...visibleTo(shop.city, now), status: 'OPEN', ...(visit && { createdAt: { gt: visit.seenAt } }), answers: { none: { storeId: shop.id } } },
    });
  }

  /**
   * « Je l'ai » by a copy (story 11-09), the studio's publish hook (`CopyPublishedHooks`), inside the
   * publish's transaction: the request the draft was opened for gets the shop's answer pointing to
   * the copy (its price and condition are the answer), takes the copy's book when it named none, and
   * turns FOUND with one `REQUEST_FOUND` to each waiting reader when it was still open. A request
   * found meanwhile gets the answer only (the shop joins the reader's row; nobody is told twice).
   * A request the shop may no longer answer (another city, closed, past its 60 days, hidden, its
   * reader's account going) answers nothing: the copy is published alone. So is a copy the request
   * does not ask for (review 11-09): another book than the one it names (any printing of it is that
   * book, story 15-11), or a condition its reader
   * does not accept. The studio says so before « Publier » (`describeForDraft`).
   */
  async answerWithCopy(
    tx: Prisma.TransactionClient,
    copy: PublishedForRequest,
    now = new Date(),
  ): Promise<AfterCommit[]> {
    const shop = await ownApprovedShop(tx, copy.userId);
    if (shop.id !== copy.storeId) return [];
    // The reader's account first, as their deletion locks it before its hooks (review 11-01 round 2):
    // a deletion under way makes this wait, then answer nothing.
    const owner = await tx.bookRequest.findUnique({
      where: { id: copy.requestId },
      select: { userId: true },
    });
    if (!owner || !(await lockActiveAccount(tx, owner.userId))) return [];
    // FOR NO KEY UPDATE, as a « moi aussi » or a hiding writes it: one answer and one « found » at a time.
    const [request] = await tx.$queryRaw<
      Array<{
        userId: string;
        status: string;
        acceptedCondition: AcceptedCondition;
        bookId: string | null;
        city: string;
      }>
    >(Prisma.sql`
      SELECT r."userId", r."status"::text AS "status", r."acceptedCondition"::text AS "acceptedCondition", r."bookId", r."city"::text AS "city" FROM "BookRequest" r
      WHERE r."id" = ${copy.requestId}::uuid AND r."city" = ${shop.city}::"City" AND r."hiddenAt" IS NULL
        AND ((r."status" = 'OPEN' AND r."expiresAt" > (${now.toISOString()}::timestamptz AT TIME ZONE 'UTC'))
          OR (r."status" = 'FOUND' AND r."foundAt" > (${foundShownSince(now).toISOString()}::timestamptz AT TIME ZONE 'UTC')))
      FOR NO KEY UPDATE`);
    if (!request) return [];
    // Any printing of the book asked for answers it (story 15-11): the reader names a book, not a language.
    if (request.bookId !== null && request.bookId !== copy.bookId && !(await sameWork(tx, request.bookId, copy.bookId))) return [];
    // A request typed without a catalogue pick (review 11-09 round 2): the copy answers it only when
    // its book has the title asked for, folded as the catalogue folds it. Else a changed title would
    // name the wrong book for good and send its link to every waiting reader.
    if (request.bookId === null && !(await sameTitle(tx, copy.requestId, copy.bookId))) return [];
    if (!conditionFits(request.acceptedCondition, copy.condition)) return [];
    // One answer per shop and request: an answer of before (price only) now points to the copy.
    const answer = {
      priceXaf: copy.priceXaf,
      condition: copy.condition,
      availability: null,
      bookId: copy.bookId,
      copyId: copy.listingId,
    };
    await tx.requestAnswer.upsert({
      where: {
        requestId_storeId: { requestId: copy.requestId, storeId: shop.id },
      },
      create: { requestId: copy.requestId, storeId: shop.id, ...answer },
      update: answer,
    });
    if (request.bookId === null)
      await tx.bookRequest.update({
        where: { id: copy.requestId },
        data: { bookId: copy.bookId },
      });
    if (request.status !== 'OPEN') return [];
    // The offers of the copy's book that fit, this copy among them (published in this transaction).
    const fitting = (await inStockOffersOf(tx, copy.bookId)).filter((offer) =>
      offerFits(request, offer),
    );
    if (fitting.length === 0) return [];
    const queued = await turnFound(
      tx,
      this.notifications,
      { id: copy.requestId, userId: request.userId },
      fitting,
      now,
    );
    return queued.map((notification) => () => void notification.deliver());
  }

  /**
   * The request a studio draft answers, as its shop sees it (story 11-09 review): « Pour la demande
   * « … » », its accepted condition, and whether the draft as it is would be published alone (the
   * same rules as `answerWithCopy`: the title and author compared as the catalogue groups printings,
   * `isWork`, or its other title, `isPrintingOfWork` (story 15-12), and the book the publish would
   * join, `bookJoined`, against the book the request names;
   * the condition against what its reader accepts). Null
   * once the shop may no longer answer it (`visibleTo`).
   */
  async describeForDraft(tx: Prisma.TransactionClient, requestId: string, storeId: string, draft: DraftForRequest, now = new Date()): Promise<RequestForDraft | null> {
    const shop = await tx.store.findUnique({ where: { id: storeId }, select: { city: true } });
    if (!shop) return null;
    const request = await tx.bookRequest.findFirst({
      where: { id: requestId, ...visibleTo(shop.city, now) },
      select: { id: true, title: true, acceptedCondition: true, bookId: true, supportCount: true, book: { select: { title: true } } },
    });
    if (!request) return null;
    let mismatch: RequestForDraft['mismatch'] = null;
    if (request.bookId && draft.title) {
      // As the publish groups printings (story 15-11): « Newport, Cal » is « Cal Newport », and « Beti »
      // for « Mongo Beti » stays another book (review 11-09 round 2).
      // Then the book the publish would join, as `answerWithCopy` will read it: a book grouped with no
      // other (« Collectif ») shares its title and author with books the copy may join instead, or with
      // a new one the publish would make in another language (story 15-13).
      const { title, author, fromEditionId, isbn, publisher, publishedYear, pages, language } = draft;
      const joined = author ? await bookJoined(tx, { title, author, isbn, publisher, publishedYear, pages, language }, fromEditionId) : null;
      if (
        !((await isWork(tx, request.bookId, title, author)) || (await isPrintingOfWork(tx, request.bookId, title, author))) ||
        (joined && (joined.bookId === null ? !joined.grouped : joined.bookId !== request.bookId && !(await sameWork(tx, request.bookId, joined.bookId))))
      )
        mismatch = 'BOOK';
    } else if (!request.bookId && draft.title) {
      // A typed request (review 11-09 round 2): the title asked for, folded, as `answerWithCopy` checks it.
      const [same] = await tx.$queryRaw<Array<{ same: boolean }>>(Prisma.sql`
        SELECT public.binah_normalise(${draft.title}) = public.binah_normalise(${request.title}) AS "same"`);
      if (!same?.same) mismatch = 'BOOK';
    }
    if (!mismatch && draft.condition && !conditionFits(request.acceptedCondition, draft.condition)) mismatch = 'CONDITION';
    return { id: request.id, title: request.book?.title ?? request.title, acceptedCondition: request.acceptedCondition, readers: request.supportCount + 1, mismatch };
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

/** Whether the book `bookId` has the title the request `requestId` was typed with, both folded as the catalogue folds titles. */
async function sameTitle(tx: Prisma.TransactionClient, requestId: string, bookId: string): Promise<boolean> {
  const [row] = await tx.$queryRaw<Array<{ same: boolean }>>(Prisma.sql`
    SELECT public.binah_normalise(r."title") = b."searchTitle" AS "same"
    FROM "BookRequest" r, "Book" b WHERE r."id" = ${requestId}::uuid AND b."id" = ${bookId}::uuid`);
  return row?.same === true;
}
