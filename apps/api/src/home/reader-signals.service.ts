import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { bookIdOfSlug } from '../catalog/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { CRON_LOCK, withCronLock } from '../common/cron-lock.js';
import type { Prisma } from '../generated/prisma/client.js';
import { lockActiveAccount } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type HeldPick, type Taste, TASTES } from './picks.rules.js';

/** The job's name in the scheduler, so a test can see it is registered. */
export const PRODUCT_VIEW_PURGE_JOB = 'product-view-purge';

/** How long a book opened is kept (owner decision 5): 90 days, then the daily job deletes it. */
export const VIEW_KEEP_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Africa/Douala keeps UTC+1 all year. */
const DOUALA_OFFSET_MS = 60 * 60 * 1000;

/** The day in Douala (YYYY-MM-DD) of `now`: one view row per reader, book and day. */
export function viewDay(now: Date): string {
  return new Date(now.getTime() + DOUALA_OFFSET_MS).toISOString().slice(0, 10);
}

const accountGone = () => new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Vous devez être connecté.');
const bookNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'BOOK_NOT_FOUND', 'Ce livre est introuvable.');

type Db = Pick<Prisma.TransactionClient, 'readerTaste' | 'productView' | 'readerWeekPicks'>;

/**
 * The picks held for the reader, as a home read them: `picks` for the week asked (null when none is
 * held for it), and `version`, the row's last write whatever its week (null: no row), so the list
 * is written back only over what was read (`holdPicks`).
 */
export type HeldWeek = { picks: HeldPick[] | null; version: Date | null };

/**
 * One reader's tastes and held picks are written one writer at a time (review 11-07 round 3): a
 * transaction-scoped advisory lock keyed on the reader, taken by `setTastes` and `holdPicks`.
 */
async function lockReaderPicks(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`reader-week-picks:${userId}`}, 0))`;
}

const sameTastes = (a: readonly Taste[], b: readonly Taste[]) => a.length === b.length && a.every((taste, index) => taste === b[index]);

/**
 * The reader's own signals for the connected home (story 11-07), the tables `home` owns: the
 * tastes they chose (« Vos goûts »), the books they opened (owner decision 5) and the picks held
 * for the week (review round 2). Every read and
 * write is keyed on the session's user; views are never shown to shops or anyone else.
 */
@Injectable()
export class ReaderSignals {
  private readonly logger = new Logger(ReaderSignals.name);

  constructor(private readonly prisma: PrismaService) {}

  /** The reader's tastes, in the order of `TASTES`. */
  async tastes(db: Db, userId: string): Promise<Taste[]> {
    const rows = await db.readerTaste.findMany({ where: { userId }, select: { taste: true } });
    const chosen = new Set<string>(rows.map((row) => row.taste));
    return TASTES.filter((taste) => chosen.has(taste));
  }

  /**
   * Replaces the reader's tastes with `tastes` (validated by the DTO), the account held live
   * meanwhile. The week's picks held are cleared with them: « Mettre à jour » changes the picks at
   * once (criterion 2), the next home ranks them again.
   */
  async setTastes(userId: string, tastes: readonly Taste[]): Promise<Taste[]> {
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockActiveAccount(tx, userId))) throw accountGone();
      await lockReaderPicks(tx, userId);
      await tx.readerWeekPicks.deleteMany({ where: { userId } });
      await tx.readerTaste.deleteMany({ where: { userId } });
      if (tastes.length > 0) await tx.readerTaste.createMany({ data: tastes.map((taste) => ({ userId, taste })) });
      return this.tastes(tx, userId);
    });
  }

  /**
   * The reader opened `bookSlug`'s page: one row per reader, book and Douala day (a second visit
   * that day writes nothing). An unknown book is `BOOK_NOT_FOUND`.
   */
  async recordView(userId: string, bookSlug: string, now: Date = new Date()): Promise<void> {
    const bookId = await bookIdOfSlug(this.prisma, bookSlug);
    if (bookId === null) throw bookNotFound();
    try {
      await this.prisma.$transaction(async (tx) => {
        if (!(await lockActiveAccount(tx, userId))) throw accountGone();
        await tx.productView.createMany({ data: [{ userId, bookId, day: viewDay(now), viewedAt: now }], skipDuplicates: true });
      });
    } catch (error) {
      // The book deleted between the read and the write.
      if ((error as { code?: string }).code === 'P2003') throw bookNotFound();
      throw error;
    }
  }

  /**
   * The books the reader opened from `since` until `before` (excluded), the latest first, each once
   * with its latest view, at most `limit`.
   */
  async recentViews(db: Db, userId: string, since: Date, before: Date, limit: number): Promise<{ bookId: string; viewedAt: Date }[]> {
    const rows = await db.productView.findMany({
      where: { userId, viewedAt: { gte: since, lt: before } },
      orderBy: [{ viewedAt: 'desc' }, { bookId: 'asc' }],
      take: limit * 4,
      select: { bookId: true, viewedAt: true },
    });
    const seen = new Set<string>();
    return rows.filter((row) => !seen.has(row.bookId) && seen.add(row.bookId)).slice(0, limit);
  }

  /** The picks held for the reader's `week` (`pickWeek`), in order, and the row's version (`HeldWeek`). */
  async heldPicks(db: Db, userId: string, week: string): Promise<HeldWeek> {
    const row = await db.readerWeekPicks.findUnique({ where: { userId }, select: { week: true, bookIds: true, matchPercents: true, updatedAt: true } });
    if (!row) return { picks: null, version: null };
    const picks = row.week === week ? row.bookIds.map((bookId, index) => ({ bookId, matchPercent: row.matchPercents[index] ?? 0 })) : null;
    return { picks, version: row.updatedAt };
  }

  /**
   * Holds `picks` for the reader's `week`, over the week held before (one row per reader), only if
   * nothing moved since the home read its inputs (review 11-07 round 3): the row is still the one
   * read (`version`, null when there was none) and the tastes are still `tastes`. Otherwise a
   * `PUT /tastes` came in between, and the list ranked on the old tastes is dropped: the next home
   * ranks the new ones. Written only while the account is live, so a home read racing the account's
   * deletion leaves nothing. Says whether it wrote.
   */
  async holdPicks(userId: string, week: string, picks: readonly HeldPick[], read: { version: Date | null; tastes: readonly Taste[] }): Promise<boolean> {
    const data = { week, bookIds: picks.map((pick) => pick.bookId), matchPercents: picks.map((pick) => pick.matchPercent) };
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockActiveAccount(tx, userId))) return false;
      await lockReaderPicks(tx, userId);
      const row = await tx.readerWeekPicks.findUnique({ where: { userId }, select: { updatedAt: true } });
      if ((row?.updatedAt.getTime() ?? null) !== (read.version?.getTime() ?? null)) return false;
      if (!sameTastes(await this.tastes(tx, userId), read.tastes)) return false;
      if (row) await tx.readerWeekPicks.update({ where: { userId }, data });
      else await tx.readerWeekPicks.create({ data: { userId, ...data } });
      return true;
    });
  }

  /** Account deletion (an anonymisation, 02-06): the reader's tastes, views and held picks go with it, in its transaction. */
  async forgetReader(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.readerWeekPicks.deleteMany({ where: { userId } });
    await tx.readerTaste.deleteMany({ where: { userId } });
    await tx.productView.deleteMany({ where: { userId } });
  }

  /** Once a day, under the cron lock (story 14-04): views older than 90 days are deleted. */
  @Cron(CronExpression.EVERY_DAY_AT_4AM, { name: PRODUCT_VIEW_PURGE_JOB })
  async purgeDaily(): Promise<void> {
    await withCronLock(this.prisma, CRON_LOCK.PRODUCT_VIEW_PURGE, async () => {
      this.logger.log(`Book views purged: ${await this.purge()}`);
    });
  }

  async purge(now: Date = new Date()): Promise<number> {
    const { count } = await this.prisma.productView.deleteMany({ where: { viewedAt: { lt: new Date(now.getTime() - VIEW_KEEP_DAYS * DAY_MS) } } });
    return count;
  }
}

