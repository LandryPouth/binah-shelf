import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CatalogCopiesService, type ListingCopyDto } from '../catalog/public/index.js';
import { CRON_LOCK, type CronRun, withCronLock } from '../common/cron-lock.js';
import { formatPrice } from '../common/format.js';
import { NotificationsService, type QueuedNotification } from '../notifications/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type CopyNow, priceDropAllowed, shelfChange } from './shelf-alerts.rules.js';
import { lockReader } from './shelf.service.js';

export const SHELF_ALERTS_JOB = 'shelf-alerts';
/** Every 15 minutes, on the quarter hour (seconds first, as `@nestjs/schedule` reads it). */
export const SHELF_ALERTS_EVERY_15_MINUTES = '0 */15 * * * *';

/** The readers one run reads at a time (all their kept copies with them); it pages on until it has seen them all. */
export const READERS_BATCH = 200;

/** What a price-drop message is about: the reader (their copies announced together). */
export const SHELF_PRICE_DROP_REF = 'ShelfPriceDrop';
/** What a back-in-stock message is about: the copy. */
export const SHELF_BACK_IN_STOCK_REF = 'Listing';

type Item = { userId: string; listingId: string; seenPriceXaf: number; seenInStock: boolean; priceDropNotifiedAt: Date | null };

/** The copy as the rules read it: one a reader may reach and buy from (`catalog/public`). */
const copyNow = (copy: ListingCopyDto | undefined): CopyNow | undefined =>
  copy && { priceXaf: copy.priceXaf, inStock: copy.inStock, announceable: !copy.withdrawn && copy.store !== null };

/**
 * The shelf's alerts (story 11-06): every 15 minutes, each kept copy against the catalog. A copy
 * that got at least 5 % and 200 F cheaper is announced (all of a reader's drops in one
 * `SHELF_PRICE_DROP`, at most once a week); a copy back in stock gets one `SHELF_BACK_IN_STOCK`
 * each time it comes back. Prices and stock are read through `catalog/public` only, messages go
 * through `notifications/public`, which applies consent, the reader's switches and « STOP » at
 * send time: the baselines move here whatever becomes of the message, so turning a switch on
 * never releases a backlog. Every write is conditional on the baseline it read, under the
 * reader's lock: two runs at once tell no one twice. Runs once across instances (14-04's lock).
 */
@Injectable()
export class ShelfAlertsSweep {
  private readonly logger = new Logger(ShelfAlertsSweep.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogCopiesService,
    private readonly notifications: NotificationsService,
  ) {}

  @Cron(SHELF_ALERTS_EVERY_15_MINUTES, { name: SHELF_ALERTS_JOB })
  async scheduled(): Promise<CronRun<number> | { status: 'failed' }> {
    try {
      return await withCronLock(this.prisma, CRON_LOCK.SHELF_ALERTS_SWEEP, () => this.sweep(), { timeoutMs: 10 * 60_000, minHoldMs: 30_000 });
    } catch (error) {
      // `withCronLock` has already reported it (once, with the run's id): only logged here.
      this.logger.error(`Shelf alerts sweep failed: ${error instanceof Error ? error.message : String(error)}`);
      return { status: 'failed' };
    }
  }

  /** One run, as the schedule takes it: under the lock, or skipped when another instance holds it. */
  run(hold: { minHoldMs?: number } = {}): Promise<CronRun<number>> {
    return withCronLock(this.prisma, CRON_LOCK.SHELF_ALERTS_SWEEP, () => this.sweep(), hold);
  }

  /** Every reader with a kept copy, a page of readers at a time; the number of messages queued. */
  async sweep(now = new Date()): Promise<number> {
    let queued = 0;
    let after: string | null = null;
    for (;;) {
      const readers: { userId: string }[] = await this.prisma.shelfItem.findMany({
        where: after ? { userId: { gt: after } } : {},
        distinct: ['userId'],
        orderBy: { userId: 'asc' },
        take: READERS_BATCH,
        select: { userId: true },
      });
      if (readers.length === 0) break;
      const items: Item[] = await this.prisma.shelfItem.findMany({
        where: { userId: { in: readers.map((reader) => reader.userId) } },
        select: { userId: true, listingId: true, seenPriceXaf: true, seenInStock: true, priceDropNotifiedAt: true },
      });
      const copies = new Map((await this.catalog.copies([...new Set(items.map((item) => item.listingId))])).map((copy) => [copy.listingId, copy]));
      for (const { userId } of readers) {
        const own = items.filter((item) => item.userId === userId);
        queued += await this.reader(userId, own, copies, now);
      }
      if (readers.length < READERS_BATCH) break;
      after = readers.at(-1)!.userId;
    }
    if (queued > 0) this.logger.log(`Shelf alerts queued: ${queued}`);
    return queued;
  }

  /** One reader's kept copies: the silent moves, each copy back, then their drops in one message. */
  private async reader(userId: string, items: Item[], copies: Map<string, ListingCopyDto>, now: Date): Promise<number> {
    const drops: { item: Item; priceXaf: number }[] = [];
    const sent: QueuedNotification[] = [];
    for (const item of items) {
      const copy = copyNow(copies.get(item.listingId));
      const change = shelfChange(item, copy);
      if (change.stock === 'out')
        await this.prisma.shelfItem.updateMany({ where: { userId, listingId: item.listingId, seenInStock: true }, data: { seenInStock: false } });
      if (change.stock === 'back') sent.push(...(await this.backInStock(userId, item.listingId, now)));
      if (change.price === 'drop' && copy) drops.push({ item, priceXaf: copy.priceXaf });
    }
    if (drops.length > 0) sent.push(...(await this.priceDrops(userId, drops, now)));
    // After the commits, without waiting: the sweep never waits on WhatsApp (the outbox sweep retries).
    for (const notification of sent) void notification.deliver();
    return sent.length;
  }

  /** `seenInStock` false → true, once: whoever moves it queues the message. */
  private backInStock(userId: string, listingId: string, now: Date): Promise<QueuedNotification[]> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.shelfItem.updateMany({ where: { userId, listingId, seenInStock: false }, data: { seenInStock: true, backInStockNotifiedAt: now } });
      if (count === 0) return [];
      return [await this.notifications.notify(tx, { userId, kind: 'SHELF_BACK_IN_STOCK', ref: { type: SHELF_BACK_IN_STOCK_REF, id: listingId } })];
    });
  }

  /**
   * The reader's drops, in one message when their last one is at least 7 days old; otherwise
   * nothing moves, and the drops are told once the week is over. Under the reader's lock, the
   * last message is read again, and each baseline moves only from the value read.
   */
  private priceDrops(userId: string, drops: { item: Item; priceXaf: number }[], now: Date): Promise<QueuedNotification[]> {
    return this.prisma.$transaction(async (tx) => {
      await lockReader(tx, userId);
      const last = await tx.shelfItem.findFirst({
        where: { userId, priceDropNotifiedAt: { not: null } },
        orderBy: { priceDropNotifiedAt: 'desc' },
        select: { priceDropNotifiedAt: true },
      });
      if (!priceDropAllowed(last?.priceDropNotifiedAt ?? null, now)) return [];
      let moved = 0;
      for (const { item, priceXaf } of drops) {
        const { count } = await tx.shelfItem.updateMany({
          where: { userId, listingId: item.listingId, seenPriceXaf: item.seenPriceXaf },
          data: { seenPriceXaf: priceXaf, droppedFromXaf: item.seenPriceXaf, priceDropNotifiedAt: now, priceDropSeenAt: null },
        });
        moved += count;
      }
      if (moved === 0) return [];
      return [await this.notifications.notify(tx, { userId, kind: 'SHELF_PRICE_DROP', ref: { type: SHELF_PRICE_DROP_REF, id: userId } })];
    });
  }

  /**
   * What a `shelf_price_drop` message says, in the reader's language: the title of one copy of
   * their last drop, its new price, and how many copies dropped with it; null once none of them
   * is on the shelf, or a copy a reader may reach.
   */
  async priceDropMessage(userId: string, language: 'fr' | 'en'): Promise<string[] | null> {
    const last = await this.prisma.shelfItem.findFirst({
      where: { userId, priceDropNotifiedAt: { not: null } },
      orderBy: { priceDropNotifiedAt: 'desc' },
      select: { priceDropNotifiedAt: true },
    });
    if (!last?.priceDropNotifiedAt) return null;
    const items = await this.prisma.shelfItem.findMany({
      where: { userId, priceDropNotifiedAt: last.priceDropNotifiedAt },
      orderBy: [{ createdAt: 'desc' }, { listingId: 'asc' }],
      select: { listingId: true, seenPriceXaf: true },
    });
    const copies = await this.catalog.copies(items.map((item) => item.listingId));
    const reachable = items.filter((item) => {
      const copy = copyNow(copies.find((candidate) => candidate.listingId === item.listingId));
      return copy?.announceable === true;
    });
    const first = reachable[0];
    if (!first) return null;
    const title = copies.find((copy) => copy.listingId === first.listingId)!.book.title;
    return [title, formatPrice(language, first.seenPriceXaf), String(reachable.length)];
  }

  /** What a `shelf_back_in_stock` message says: the title, the shop and the price; null once the copy is not in stock any more. */
  async backInStockMessage(listingId: string, language: 'fr' | 'en'): Promise<string[] | null> {
    const [copy] = await this.catalog.copies([listingId]);
    if (!copy || !copy.inStock || copy.withdrawn || !copy.store) return null;
    return [copy.book.title, copy.store.name, formatPrice(language, copy.priceXaf)];
  }
}
