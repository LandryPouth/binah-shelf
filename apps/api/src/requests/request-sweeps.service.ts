import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { inStockOffersOf, type InStockOffer } from '../catalog/public/index.js';
import { CRON_LOCK, type CronLockKey, type CronRun, reportCronError, withCronLock } from '../common/cron-lock.js';
import { formatPrice } from '../common/format.js';
import { NotificationsService, type QueuedNotification } from '../notifications/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type AcceptedCondition, offerFits, REQUEST_REF } from './request-rules.js';

export const REQUEST_EXPIRY_JOB = 'request-expiry';
export const REQUEST_FOUND_JOB = 'request-found';

/** The most requests one « found » run checks (oldest first); the next run takes the rest. */
const FOUND_BATCH = 500;

type Candidate = { id: string; userId: string; city: string; acceptedCondition: AcceptedCondition; budgetXaf: number | null; bookId: string };

/** What a found request snapshots of the offers that fit, for « Trouvé chez … ». */
function foundFacts(fitting: InStockOffer[]) {
  const cheapest = fitting.reduce((low, offer) => (offer.priceXaf < low.priceXaf ? offer : low));
  const shops = new Set(fitting.map((offer) => offer.storeId)).size;
  return { foundShops: shops, foundPriceXaf: cheapest.priceXaf, foundShopName: shops === 1 ? cheapest.storeName : null, foundCondition: shops === 1 ? cheapest.condition : null };
}

/**
 * The life of a request (story 11-04): the daily sweep closes the open ones past their 60 days;
 * every ten minutes, an open request linked to a book turns FOUND once a shop of its city has the
 * book in stock in a condition it accepts and within its budget (read through `catalog/public`, so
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

  /** OPEN past its 60 days → CLOSED (the lists already leave it out from that moment). */
  async closeExpired(now = new Date()): Promise<number> {
    const { count } = await this.prisma.bookRequest.updateMany({ where: { status: 'OPEN', expiresAt: { lte: now } }, data: { status: 'CLOSED' } });
    if (count > 0) this.logger.log(`Requests closed after 60 days: ${count}`);
    return count;
  }

  /** The open requests linked to a book that a shop of their city now sells as they asked → FOUND. */
  async markFound(now = new Date()): Promise<number> {
    const candidates = (await this.prisma.bookRequest.findMany({
      where: { status: 'OPEN', hiddenAt: null, expiresAt: { gt: now }, bookId: { not: null } },
      orderBy: { createdAt: 'asc' },
      take: FOUND_BATCH,
      select: { id: true, userId: true, city: true, acceptedCondition: true, budgetXaf: true, bookId: true },
    })) as Candidate[];
    const offersOf = new Map<string, InStockOffer[]>();
    let found = 0;
    for (const request of candidates) {
      if (!offersOf.has(request.bookId)) offersOf.set(request.bookId, await inStockOffersOf(this.prisma, request.bookId));
      const fitting = offersOf.get(request.bookId)!.filter((offer) => offerFits(request, offer));
      if (fitting.length === 0) continue;
      const queued = await this.prisma.$transaction(async (tx) => {
        // Only from OPEN: a request found, closed or hidden meanwhile is left alone, and no one is told twice.
        const { count } = await tx.bookRequest.updateMany({ where: { id: request.id, status: 'OPEN', hiddenAt: null }, data: { status: 'FOUND', foundAt: now, ...foundFacts(fitting) } });
        if (count === 0) return [];
        const supporters = await tx.requestSupport.findMany({ where: { requestId: request.id }, select: { userId: true } });
        const people = [request.userId, ...supporters.map((support) => support.userId)];
        const sent: QueuedNotification[] = [];
        for (const userId of new Set(people)) sent.push(await this.notifications.notify(tx, { userId, kind: 'REQUEST_FOUND', ref: { type: REQUEST_REF, id: request.id } }));
        return sent;
      });
      if (queued.length > 0) found++;
      // After the commit, without waiting: the sweep never waits on WhatsApp (the outbox sweep retries).
      for (const notification of queued) void notification.deliver();
    }
    if (found > 0) this.logger.log(`Requests found: ${found}`);
    return found;
  }

  /**
   * What a `request_found` message says, in the reader's language: the title, where (the shop, or
   * how many shops) and the lowest price; null once the request is gone or hidden.
   */
  async foundMessage(requestId: string, language: 'fr' | 'en'): Promise<string[] | null> {
    const request = await this.prisma.bookRequest.findUnique({
      where: { id: requestId },
      select: { title: true, status: true, hiddenAt: true, foundShops: true, foundPriceXaf: true, foundShopName: true },
    });
    if (!request || request.status !== 'FOUND' || request.hiddenAt || request.foundShops === null || request.foundPriceXaf === null) return null;
    const where = request.foundShopName ?? (language === 'en' ? `${request.foundShops} bookshops` : `${request.foundShops} boutiques`);
    return [request.title, where, formatPrice(language, request.foundPriceXaf)];
  }

  private async guarded(key: CronLockKey, run: () => Promise<CronRun<number>>): Promise<CronRun<number> | { status: 'failed' }> {
    try {
      return await run();
    } catch (error) {
      reportCronError(error, key);
      this.logger.error(`Request sweep ${key} failed: ${error instanceof Error ? error.message : String(error)}`);
      return { status: 'failed' };
    }
  }
}
