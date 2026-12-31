import { HttpStatus, Injectable } from '@nestjs/common';
import type { ListingCopyDto } from '../catalog/catalog-copies.dto.js';
import { CatalogCopiesService } from '../catalog/catalog-copies.service.js';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import { lockActiveAccount } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SHELF_MAX, type ShelfDropDto, type ShelfItemDto } from './shelf.dto.js';

/** The first key of the shelf's advisory locks (two-key form): its own space, never another lock's. */
const SHELF_LOCK_CLASS = 606;

const listingNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'LISTING_NOT_FOUND', 'Cet exemplaire est introuvable.');
/** The account was deleted while the keep was on its way: the same answer as a session gone. */
const accountGone = () => new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Vous devez être connecté.');

/**
 * The price a kept copy dropped from (story 11-06), while its reader has not seen the drop on their
 * shelf and it still holds: the copy is in stock under that price. Null otherwise.
 */
function dropFrom(copy: ListingCopyDto, row: { droppedFromXaf: number | null; priceDropSeenAt: Date | null } | undefined): number | null {
  if (!row || row.droppedFromXaf === null || row.priceDropSeenAt !== null) return null;
  return copy.inStock && !copy.withdrawn && copy.priceXaf < row.droppedFromXaf ? row.droppedFromXaf : null;
}

/** The reader's own lock (two-key form): the keep's count and insert, and the account deletion's removal. */
export const lockReader = (tx: Prisma.TransactionClient, userId: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(${SHELF_LOCK_CLASS}::int, hashtext(${userId}))`;

/**
 * « Mon étagère » (story 06-06): the copies a reader keeps aside. Every method takes the
 * session's user id and filters on it; nothing here takes a user id from a request. Copies
 * are read through the catalog's `CatalogCopiesService`, never its tables.
 */
@Injectable()
export class ShelfService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogCopiesService,
  ) {}

  /**
   * The reader's kept copies, newest first (a copy deleted by its shop is gone with its row), each
   * with the price it dropped from when the reader has not seen that drop yet (story 11-06).
   */
  async list(userId: string): Promise<ShelfItemDto[]> {
    const rows = await this.prisma.shelfItem.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { listingId: 'asc' }],
      select: { listingId: true, droppedFromXaf: true, priceDropSeenAt: true },
    });
    const byId = new Map(rows.map((row) => [row.listingId, row]));
    const copies = await this.catalog.copies(rows.map((row) => row.listingId));
    // The copies are this call's own: each takes its drop in place.
    return copies.map((copy) => Object.assign(copy, { priceDropFromXaf: dropFrom(copy, byId.get(copy.listingId)) }));
  }

  /**
   * The reader opened their shelf (story 11-06): the « Prix en baisse » badges it showed are gone.
   * Only those: of `listingIds`, the reader's own copies whose drop the shelf shows now (in stock
   * under the struck price); a drop not shown (sold out) stays for a later visit. Only the badge:
   * the baselines of the alerts are not touched.
   */
  async seeDrops(userId: string, listingIds: string[], now = new Date()): Promise<void> {
    if (listingIds.length === 0) return;
    const where = { userId, listingId: { in: listingIds }, droppedFromXaf: { not: null }, priceDropSeenAt: null };
    const rows = await this.prisma.shelfItem.findMany({ where, select: { listingId: true, droppedFromXaf: true, priceDropSeenAt: true } });
    const byId = new Map(rows.map((row) => [row.listingId, row]));
    const shown = (await this.catalog.copies(rows.map((row) => row.listingId))).filter((copy) => dropFrom(copy, byId.get(copy.listingId)) !== null);
    if (shown.length === 0) return;
    await this.prisma.shelfItem.updateMany({ where: { ...where, listingId: { in: shown.map((copy) => copy.listingId) } }, data: { priceDropSeenAt: now } });
  }

  /**
   * For the connected home (story 11-07, through `shelf/public`): how many copies the reader keeps,
   * and the drops they have not seen on their shelf yet, the latest first. Read through `db`, the
   * home's bounded transaction (its statement limit applies).
   */
  async summary(userId: string, db: Prisma.TransactionClient = this.prisma): Promise<{ count: number; drops: ShelfDropDto[] }> {
    const [count, unseen] = await Promise.all([
      db.shelfItem.count({ where: { userId } }),
      db.shelfItem.findMany({
        where: { userId, droppedFromXaf: { not: null }, priceDropSeenAt: null },
        orderBy: [{ priceDropNotifiedAt: 'desc' }, { listingId: 'asc' }],
        select: { listingId: true, droppedFromXaf: true, priceDropSeenAt: true },
      }),
    ]);
    const byId = new Map(unseen.map((row) => [row.listingId, row]));
    const drops = (await this.catalog.copies(unseen.map((row) => row.listingId), db)).flatMap((copy) => {
      const fromXaf = dropFrom(copy, byId.get(copy.listingId));
      return fromXaf === null ? [] : [{ listingId: copy.listingId, title: copy.book.title, language: copy.language, fromXaf, priceXaf: copy.priceXaf }];
    });
    return { count, drops };
  }

  /**
   * The copies the reader keeps, the latest kept first, at most `limit` (story 11-07): the connected
   * home reads their books (never suggested again; their rayons and authors are signals) and shops.
   * Read through `db`, the home's bounded transaction (its statement limit applies).
   */
  async keptCopies(userId: string, limit: number, db: Prisma.TransactionClient = this.prisma): Promise<{ listingId: string; keptAt: Date }[]> {
    const rows = await db.shelfItem.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { listingId: 'asc' }],
      take: limit,
      select: { listingId: true, createdAt: true },
    });
    return rows.map((row) => ({ listingId: row.listingId, keptAt: row.createdAt }));
  }

  /**
   * Keeps `listingId` on the reader's shelf. `created`: a new row; `kept`: it was already
   * there (idempotent, even on a full shelf). The count and the insert run under a lock on
   * this reader, so two requests at once cannot pass 500 together. First, the account is
   * held live (`lockActiveAccount`, before the reader's lock: the deletion takes them in that
   * same order): a deletion under way answers 401 once it commits, one that starts later
   * waits and removes this row with the rest (`forgetReader`). A copy the catalog says no
   * reader may reach (unknown, deleted, or of a shop not approved) is `LISTING_NOT_FOUND`.
   */
  async keep(userId: string, listingId: string): Promise<'created' | 'kept'> {
    // A copy of a shop not approved is 404 like an unknown one, kept already or not (story 03-01);
    // so is one its seller withdrew (`CatalogCopiesService.isReachable`'s rule).
    const [copy] = await this.catalog.copies([listingId]);
    if (!copy || copy.store === null || copy.withdrawn) throw listingNotFound();
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (!(await lockActiveAccount(tx, userId))) throw accountGone();
        await lockReader(tx, userId);
        const where = { userId_listingId: { userId, listingId } };
        if (await tx.shelfItem.findUnique({ where, select: { userId: true } })) return 'kept';
        if ((await tx.shelfItem.count({ where: { userId } })) >= SHELF_MAX)
          throw new ApiError(
            HttpStatus.CONFLICT,
            'SHELF_FULL',
            `Votre étagère est pleine : ${SHELF_MAX} livres au plus. Retirez-en un pour garder celui-ci.`,
          );
        // The alerts' baselines (story 11-06): its price and stock as the reader kept it.
        await tx.shelfItem.create({ data: { userId, listingId, seenPriceXaf: copy.priceXaf, seenInStock: copy.inStock } });
        return 'created';
      });
    } catch (error) {
      // The copy deleted by its shop between the check and the insert.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') throw listingNotFound();
      throw error;
    }
  }

  /** Takes `listingId` off the reader's shelf; nothing to take off is not an error. */
  async remove(userId: string, listingId: string): Promise<void> {
    await this.prisma.shelfItem.deleteMany({ where: { userId, listingId } });
  }

  /**
   * Every kept copy of `userId`, inside the account deletion's transaction (`AccountDeletionHooks`),
   * under the reader's lock: a keep that got there first has committed its row, removed here.
   */
  async forgetReader(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await lockReader(tx, userId);
    await tx.shelfItem.deleteMany({ where: { userId } });
  }
}
