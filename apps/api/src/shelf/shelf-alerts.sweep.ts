import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CatalogCopiesService, type ListingCopyDto } from '../catalog/public/index.js';
import { CRON_LOCK, type CronRun, withCronLock } from '../common/cron-lock.js';
import { copyTitle, formatPrice } from '../common/format.js';
import { NotificationsService, type QueuedNotification } from '../notifications/public/index.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { backInStockAllowed, type CopyNow, priceDropAllowed, shelfChange } from './shelf-alerts.rules.js';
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

type Item = { userId: string; listingId: string; seenPriceXaf: number | null; seenInStock: boolean | null; backInStockNotifiedAt: Date | null };
/** A kept copy whose baselines are known (set at keep time, or by a sweep since). */
type Known = Item & { seenPriceXaf: number; seenInStock: boolean };

const known = (item: Item): item is Known => item.seenPriceXaf !== null && item.seenInStock !== null;

/** The copy as the rules read it: one a reader may reach and buy from (`catalog/public`). */
const copyNow = (copy: ListingCopyDto | undefined): CopyNow | undefined =>
  copy && { priceXaf: copy.priceXaf, inStock: copy.inStock, announceable: !copy.withdrawn && copy.store !== null };

/**
 * The shelf's alerts (story 11-06): every 15 minutes, each kept copy against the catalog. A copy
 * that got at least 5 % and 200 F cheaper is announced (all of a reader's drops in one
 * `SHELF_PRICE_DROP`, at most once a week); a copy back in stock gets one `SHELF_BACK_IN_STOCK`
 * each time it comes back, at most once a day. Prices and stock are read through `catalog/public` only, messages go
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
      // Keyset on the primary key's first column: each page reads from where the last one ended
      // (Prisma's `distinct` with `take` reads the whole table at every page).
      const readers: { userId: string }[] = await this.prisma.$queryRaw<{ userId: string }[]>`
        SELECT DISTINCT "userId"::text AS "userId" FROM "ShelfItem"
        ${after ? Prisma.sql`WHERE "userId" > ${after}::uuid` : Prisma.empty}
        ORDER BY 1 LIMIT ${READERS_BATCH}`;
      if (readers.length === 0) break;
      const items: Item[] = await this.prisma.shelfItem.findMany({
        where: { userId: { in: readers.map((reader) => reader.userId) } },
        select: { userId: true, listingId: true, seenPriceXaf: true, seenInStock: true, backInStockNotifiedAt: true },
      });
      const copies = new Map((await this.catalog.copies([...new Set(items.map((item) => item.listingId))])).map((copy) => [copy.listingId, copy]));
      const byReader = new Map<string, Item[]>();
      for (const item of items) byReader.set(item.userId, [...(byReader.get(item.userId) ?? []), item]);
      for (const { userId } of readers) {
        // One reader's failure is logged and the sweep goes on: the others are still told.
        try {
          queued += await this.reader(userId, byReader.get(userId) ?? [], copies, now);
        } catch (error) {
          this.logger.error(`Shelf alerts of one reader not swept: ${error instanceof Error ? error.name : 'unknown error'}`);
        }
      }
      if (readers.length < READERS_BATCH) break;
      after = readers.at(-1)!.userId;
    }
    if (queued > 0) this.logger.log(`Shelf alerts queued: ${queued}`);
    return queued;
  }

  /** One reader's kept copies: the silent moves, each copy back, then their drops in one message. */
  private async reader(userId: string, items: Item[], copies: Map<string, ListingCopyDto>, now: Date): Promise<number> {
    const drops: { item: Known; priceXaf: number }[] = [];
    const sent: QueuedNotification[] = [];
    for (const item of items) {
      const copy = copyNow(copies.get(item.listingId));
      if (!known(item)) {
        await this.startFrom(item, copy);
        continue;
      }
      const change = shelfChange(item, copy);
      if (change.stock === 'out')
        await this.prisma.shelfItem.updateMany({ where: { userId, listingId: item.listingId, seenInStock: true }, data: { seenInStock: false } });
      if (change.stock === 'back' && copy) sent.push(...(await this.backInStock(item, copy.priceXaf, now)));
      if (change.price === 'drop' && copy) drops.push({ item, priceXaf: copy.priceXaf });
    }
    if (drops.length > 0) sent.push(...(await this.priceDrops(userId, drops, now)));
    // After the commits, without waiting: the sweep never waits on WhatsApp (the outbox sweep retries).
    for (const notification of sent) void notification.deliver();
    return sent.length;
  }

  /**
   * A copy kept by code from before 11-06 (a deploy window, a revert) has no baselines: they start
   * from the copy as it is, silently, as the migration started the copies kept before it. A copy
   * the catalog no longer has waits as it is. A copy no one may reach (withdrawn, shop not
   * approved) starts in stock: its shop coming back, or the copy put back on sale, is never
   * itself a « back in stock », as for a copy that was in stock when its shop was suspended
   * (the rules freeze its baselines then); it is told once it runs out and comes back.
   */
  private async startFrom(item: Item, copy: CopyNow | undefined): Promise<void> {
    if (!copy) return;
    const where = { userId: item.userId, listingId: item.listingId };
    await this.prisma.shelfItem.updateMany({ where: { ...where, seenPriceXaf: null }, data: { seenPriceXaf: copy.priceXaf } });
    await this.prisma.shelfItem.updateMany({ where: { ...where, seenInStock: null }, data: { seenInStock: copy.announceable ? copy.inStock : true } });
  }

  /**
   * `seenInStock` false → true, once: whoever moves it queues the message. The message gives the
   * price, so a copy back cheaper is not a drop as well: its baseline goes down to that price
   * (never up: a rise is no deal, criterion 2). Within 24 hours of the copy's last message, it
   * comes back silently (a checkout's hold that expires, again and again): its price baseline
   * stays, so a drop meanwhile is still told as a drop.
   */
  private async backInStock(item: Known, priceXaf: number, now: Date): Promise<QueuedNotification[]> {
    const { userId, listingId } = item;
    if (!backInStockAllowed(item.backInStockNotifiedAt, now)) {
      await this.prisma.shelfItem.updateMany({ where: { userId, listingId, seenInStock: false }, data: { seenInStock: true } });
      return [];
    }
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.shelfItem.updateMany({
        where: { userId, listingId, seenInStock: false, backInStockNotifiedAt: item.backInStockNotifiedAt },
        data: { seenInStock: true, backInStockNotifiedAt: now, seenPriceXaf: Math.min(item.seenPriceXaf, priceXaf) },
      });
      if (count === 0) return [];
      return [await this.notifications.notify(tx, { userId, kind: 'SHELF_BACK_IN_STOCK', ref: { type: SHELF_BACK_IN_STOCK_REF, id: listingId }, at: now })];
    });
  }

  /**
   * The reader's drops, in one message when their last one that may have reached them is at least
   * 7 days old; otherwise nothing moves, and the drops are told once the week is over. The last
   * message is read from the outbox (`notifications/public`), so it holds after the copy it was
   * about left the shelf; a SKIPPED one (switch off, no consent) told no one and does not count.
   * Under the reader's lock, the last message is read again, and each baseline moves only from
   * the value read. The struck price stays the highest the reader has not seen yet.
   */
  private priceDrops(userId: string, drops: { item: Known; priceXaf: number }[], now: Date): Promise<QueuedNotification[]> {
    return this.prisma.$transaction(async (tx) => {
      await lockReader(tx, userId);
      if (!priceDropAllowed(await this.notifications.lastAskedAt(tx, userId, 'SHELF_PRICE_DROP'), now)) return [];
      let moved = 0;
      for (const { item, priceXaf } of drops) {
        moved += await tx.$executeRaw`
          UPDATE "ShelfItem" SET
            "seenPriceXaf" = ${priceXaf},
            "droppedFromXaf" = CASE WHEN "droppedFromXaf" IS NOT NULL AND "priceDropSeenAt" IS NULL THEN "droppedFromXaf" ELSE ${item.seenPriceXaf} END,
            -- A TIMESTAMP(3) holds UTC wall-clock time, as Prisma writes it.
            "priceDropNotifiedAt" = (${now.toISOString()}::timestamptz AT TIME ZONE 'UTC'),
            "priceDropSeenAt" = NULL
          WHERE "userId" = ${userId}::uuid AND "listingId" = ${item.listingId}::uuid AND "seenPriceXaf" = ${item.seenPriceXaf}`;
      }
      if (moved === 0) return [];
      return [await this.notifications.notify(tx, { userId, kind: 'SHELF_PRICE_DROP', ref: { type: SHELF_PRICE_DROP_REF, id: userId }, at: now })];
    });
  }

  /**
   * What a `shelf_price_drop` message says, in the reader's language: the title of one copy (its
   * language with it when not the message's, story 15-15) of
   * their last drop, its new price, and how many copies dropped with it; only copies still on the
   * shelf, reachable and in stock count (a sold-out one is no deal); null once none is left.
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
      return copy?.announceable === true && copy.inStock;
    });
    const first = reachable[0];
    if (!first) return null;
    const named = copies.find((copy) => copy.listingId === first.listingId)!;
    return [copyTitle(language, named.book.title, named.language), formatPrice(language, first.seenPriceXaf!), String(reachable.length)];
  }

  /**
   * What a `shelf_back_in_stock` message says: the title, the shop and the price; null once the
   * copy is not in stock any more, or `userId` no longer keeps it.
   */
  async backInStockMessage(listingId: string, language: 'fr' | 'en', userId: string): Promise<string[] | null> {
    if (!(await this.prisma.shelfItem.findUnique({ where: { userId_listingId: { userId, listingId } }, select: { listingId: true } }))) return null;
    const [copy] = await this.catalog.copies([listingId]);
    if (!copy || !copy.inStock || copy.withdrawn || !copy.store) return null;
    return [copyTitle(language, copy.book.title, copy.language), copy.store.name, formatPrice(language, copy.priceXaf)];
  }
}
