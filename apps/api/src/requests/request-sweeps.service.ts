import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { inStockOffersOf, type InStockOffer, lockWorks } from '../catalog/public/index.js';
import { CRON_LOCK, type CronLockKey, type CronRun, reportCronError, withCronLock } from '../common/cron-lock.js';
import { formatPrice } from '../common/format.js';
import { webLink } from '../common/mail/templates.js';
import { Prisma } from '../generated/prisma/client.js';
import { NotificationsService, type QueuedNotification } from '../notifications/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { FOUND_WITH_ANOTHER_WORK, recheckFound } from './answers-of-book.js';
import { type AcceptedCondition, foundFacts, foundShownSince, offerFits, REQUEST_REF } from './request-rules.js';

export const REQUEST_EXPIRY_JOB = 'request-expiry';
export const REQUEST_FOUND_JOB = 'request-found';

/** The requests one « found » query reads; a run pages on (oldest first) until it has checked them all. */
export const FOUND_BATCH = 500;

type Candidate = { id: string; userId: string; createdAt: Date; city: string; acceptedCondition: AcceptedCondition; bookId: string };

/** A title as two printings are compared: without case, accents, apostrophes' shape or double spaces. */
const comparedTitle = (title: string) => title.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘ʼ]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * What says which copy an offer is, when it is not the book asked for as it is (story 15-12):
 * « exemplaire en anglais : Houseboy », « exemplaire en anglais » (same title), « exemplaire : … »
 * (same language or none given); null: nothing differs.
 */
function copyWords(language: 'fr' | 'en', asked: { title: string; language: string | null }, offer: InStockOffer): string | null {
  const otherTitle = comparedTitle(offer.title) !== comparedTitle(asked.title);
  const otherLanguage = offer.language !== null && offer.language !== asked.language ? new Intl.DisplayNames([language], { type: 'language' }).of(offer.language) : undefined;
  if (!otherTitle && !otherLanguage) return null;
  const copy = language === 'en' ? (otherLanguage ? `${otherLanguage} copy` : 'copy') : otherLanguage ? `exemplaire en ${otherLanguage}` : 'exemplaire';
  return otherTitle ? `${copy}${language === 'en' ? ':' : ' :'} ${offer.title}` : copy;
}

/**
 * OPEN → FOUND inside `tx`, with the facts of `fitting` (at least one offer), and one
 * `REQUEST_FOUND` queued for the requester and each supporter. Only from OPEN: a request found,
 * closed or hidden meanwhile is left alone, and no one is told twice. The one way a request is
 * found: the sweep (11-04) and a shop's « Je l'ai » by a copy (11-09). The caller delivers after its commit.
 */
export async function turnFound(
  tx: Prisma.TransactionClient,
  notifications: NotificationsService,
  request: { id: string; userId: string },
  fitting: InStockOffer[],
  now: Date,
): Promise<QueuedNotification[]> {
  const { count } = await tx.bookRequest.updateMany({ where: { id: request.id, status: 'OPEN', hiddenAt: null }, data: { status: 'FOUND', foundAt: now, ...foundFacts(fitting) } });
  if (count === 0) return [];
  const supporters = await tx.requestSupport.findMany({ where: { requestId: request.id }, select: { userId: true } });
  const people = [request.userId, ...supporters.map((support) => support.userId)];
  const sent: QueuedNotification[] = [];
  for (const userId of new Set(people)) sent.push(await notifications.notify(tx, { userId, kind: 'REQUEST_FOUND', ref: { type: REQUEST_REF, id: request.id } }));
  return sent;
}

/**
 * The life of a request (story 11-04): the daily sweep closes the open ones past their 60 days,
 * and the found ones 60 days after they were found;
 * every ten minutes, an open request linked to a book turns FOUND once a shop of its city has the
 * book in stock in a condition it accepts, at any price (story 11-09; read through `catalog/public`, so
 * `listings` never calls `requests`). The requester and every supporter get one `REQUEST_FOUND`.
 * Each runs once across instances (story 14-04's lock).
 */
@Injectable()
export class RequestSweeps {
  private readonly logger = new Logger(RequestSweeps.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_2AM, { name: REQUEST_EXPIRY_JOB, timeZone: 'UTC' })
  async expiry(): Promise<CronRun<number> | { status: 'failed' }> {
    return this.guarded(CRON_LOCK.REQUEST_EXPIRY_SWEEP, () => withCronLock(this.prisma, CRON_LOCK.REQUEST_EXPIRY_SWEEP, () => this.closeExpired()));
  }

  @Cron(CronExpression.EVERY_10_MINUTES, { name: REQUEST_FOUND_JOB })
  async found(): Promise<CronRun<number> | { status: 'failed' }> {
    return this.guarded(CRON_LOCK.REQUEST_FOUND_SWEEP, () => withCronLock(this.prisma, CRON_LOCK.REQUEST_FOUND_SWEEP, () => this.markFound(), { timeoutMs: 5 * 60_000, minHoldMs: 30_000 }));
  }

  /** The expiry sweep under its lock, as the daily run takes it: run, or skipped when another instance runs it. */
  runExpiry(hold: { minHoldMs?: number } = {}): Promise<CronRun<number>> {
    return withCronLock(this.prisma, CRON_LOCK.REQUEST_EXPIRY_SWEEP, () => this.closeExpired(), hold);
  }

  /**
   * OPEN past its 60 days → CLOSED (the lists already leave it out from that moment); FOUND 60 days
   * after it was found → CLOSED too, so « Trouvés » does not grow for ever (its found facts go, as
   * the database wants them only on FOUND). Their covers go with them: let go here, destroyed by the
   * daily photo cleanup (`listings`).
   */
  async closeExpired(now = new Date()): Promise<number> {
    const letGo = { status: 'CLOSED', photoUploadId: null, photoUrl: null } as const;
    const open = await this.prisma.bookRequest.updateMany({ where: { status: 'OPEN', expiresAt: { lte: now } }, data: letGo });
    const found = await this.prisma.bookRequest.updateMany({
      where: { status: 'FOUND', foundAt: { lte: foundShownSince(now) } },
      data: { ...letGo, foundAt: null, foundShops: null, foundPriceXaf: null, foundShopName: null, foundCondition: null, foundBookIds: [] },
    });
    const count = open.count + found.count;
    if (count > 0) this.logger.log(`Requests closed: ${open.count} open past 60 days, ${found.count} found more than 60 days ago`);
    return count;
  }

  /**
   * The open requests linked to a book that a shop of their city now sells as they asked → FOUND.
   * Every such request is checked each run: the run pages through them by `(createdAt, id)`, so
   * many requests no shop answers yet never keep a later one from being found. First, the found ones
   * whose book was found under a title that is no longer of it (`recheckFound`).
   */
  async markFound(now = new Date()): Promise<number> {
    await this.recheckEndedPairs(now);
    const offersOf = new Map<string, InStockOffer[]>();
    let found = 0;
    let after: { createdAt: Date; id: string } | null = null;
    for (;;) {
      const keyset = after ? { OR: [{ createdAt: { gt: after.createdAt } }, { createdAt: after.createdAt, id: { gt: after.id } }] } : {};
      const candidates = (await this.prisma.bookRequest.findMany({
        where: { status: 'OPEN', hiddenAt: null, expiresAt: { gt: now }, bookId: { not: null }, ...keyset },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: FOUND_BATCH,
        select: { id: true, userId: true, createdAt: true, city: true, acceptedCondition: true, bookId: true },
      })) as Candidate[];
      // One request that fails is reported and left for the next run: the others are still found.
      for (const request of candidates) if (await this.guardedOne(request.id, () => this.foundOne(request, offersOf, now))) found++;
      const last = candidates.at(-1);
      if (candidates.length < FOUND_BATCH || !last) break;
      after = { createdAt: last.createdAt, id: last.id };
    }
    if (found > 0) this.logger.log(`Requests found: ${found}`);
    return found;
  }

  /**
   * Story 15-12: a pair can end without the admin (an open source takes the place, a title, a language
   * or an author corrected): the requests found through the title that left are looked at again.
   */
  private async recheckEndedPairs(now: Date): Promise<void> {
    const ended = await this.prisma.$queryRaw<Array<{ id: string; bookId: string; foundBookIds: string[] }>>`
      SELECT r."id", r."bookId", r."foundBookIds"::text[] AS "foundBookIds" FROM "BookRequest" r
      WHERE r."status" = 'FOUND' AND r."hiddenAt" IS NULL AND ${FOUND_WITH_ANOTHER_WORK}
      ORDER BY r."createdAt", r."id"`;
    for (const request of ended)
      await this.guardedOne(request.id, () =>
        this.prisma.$transaction(async (tx) => {
          await lockWorks(tx, [request.bookId, ...request.foundBookIds]);
          // Asked again under the keys: the pair may be back.
          await recheckFound(tx, Prisma.sql`r."id" = ${request.id}::uuid AND ${FOUND_WITH_ANOTHER_WORK}`, now);
        }),
      );
  }

  /** `work` on the request `id`; a failure is reported and answers undefined, so the sweep goes on. */
  private async guardedOne<T>(id: string, work: () => Promise<T>): Promise<T | undefined> {
    try {
      return await work();
    } catch (error) {
      reportCronError(error, CRON_LOCK.REQUEST_FOUND_SWEEP);
      this.logger.error(`Request sweep: request ${id} set aside: ${error instanceof Error ? error.name : 'error'}`);
      return undefined;
    }
  }

  /** One request: FOUND (and its people told) when an offer of the book fits it; true if it turned. */
  private async foundOne(request: Candidate, offersOf: Map<string, InStockOffer[]>, now: Date): Promise<boolean> {
    if (!offersOf.has(request.bookId)) offersOf.set(request.bookId, await inStockOffersOf(this.prisma, request.bookId));
    const fitting = offersOf.get(request.bookId)!.filter((offer) => offerFits(request, offer));
    if (fitting.length === 0) return false;
    const queued = await this.prisma.$transaction(async (tx) => {
      // Under the work's key, the offers read again: two titles may have been separated since (story 15-12).
      await lockWorks(tx, [request.bookId]);
      const still = (await inStockOffersOf(tx, request.bookId)).filter((offer) => offerFits(request, offer));
      return still.length === 0 ? [] : turnFound(tx, this.notifications, request, still, now);
    });
    // After the commit, without waiting: the sweep never waits on WhatsApp (the outbox sweep retries).
    for (const notification of queued) void notification.deliver();
    return queued.length > 0;
  }

  /**
   * What a `request_found` message says, in the reader's language: the title, where (the shop, or
   * how many shops), the lowest price, and (story 11-09) the book's page, where every offer shows.
   * The title says which copy is at that price when it has another title or language than the book
   * asked for (story 15-12: `copyWords`);
   * null once the request is gone or hidden. The Meta template takes the link as its 4th variable.
   */
  async foundMessage(requestId: string, language: 'fr' | 'en'): Promise<string[] | null> {
    const request = await this.prisma.bookRequest.findUnique({
      where: { id: requestId },
      select: {
        title: true,
        status: true,
        hiddenAt: true,
        foundShops: true,
        foundPriceXaf: true,
        foundShopName: true,
        city: true,
        acceptedCondition: true,
        book: { select: { id: true, slug: true, title: true, language: true } },
      },
    });
    if (!request || request.status !== 'FOUND' || request.hiddenAt || request.foundShops === null || request.foundPriceXaf === null) return null;
    const price = formatPrice(language, request.foundPriceXaf);
    // The book's page (P5: every offer); a book gone since, « Mes demandes ».
    const link = webLink(request.book ? `/books/${encodeURIComponent(request.book.slug)}` : '/requests', language);
    let title = request.title;
    if (request.book) {
      const asked = { city: request.city, acceptedCondition: request.acceptedCondition as AcceptedCondition };
      const atThatPrice = (await inStockOffersOf(this.prisma, request.book.id)).filter((offer) => offerFits(asked, offer) && offer.priceXaf === request.foundPriceXaf);
      // A copy of the very book asked for at that price: nothing to add.
      const words = atThatPrice.map((offer) => copyWords(language, request.book!, offer));
      if (words.length > 0 && words.every((word) => word !== null)) title = `${title} (${words[0]})`;
    }
    // One shop: its price; several: the lowest, said as such (« dès 3 000 F », as the list says it).
    if (request.foundShopName) return [title, request.foundShopName, price, link];
    return language === 'en'
      ? [title, `${request.foundShops} bookshops`, `from ${price}`, link]
      : [title, `${request.foundShops} boutiques`, `dès ${price}`, link];
  }

  private async guarded(key: CronLockKey, run: () => Promise<CronRun<number>>): Promise<CronRun<number> | { status: 'failed' }> {
    try {
      return await run();
    } catch (error) {
      // `withCronLock` has already reported it (once, with the run's id): only logged here.
      this.logger.error(`Request sweep ${key} failed: ${error instanceof Error ? error.message : String(error)}`);
      return { status: 'failed' };
    }
  }
}
