import { HttpStatus, Injectable } from '@nestjs/common';
import type { ListingCopyDto } from '../catalog/catalog-copies.dto.js';
import { CatalogCopiesService } from '../catalog/catalog-copies.service.js';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import { lockActiveAccount } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SHELF_MAX } from './shelf.dto.js';

/** The first key of the shelf's advisory locks (two-key form): its own space, never another lock's. */
const SHELF_LOCK_CLASS = 606;

const listingNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'LISTING_NOT_FOUND', 'Cet exemplaire est introuvable.');
/** The account was deleted while the keep was on its way: the same answer as a session gone. */
const accountGone = () => new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Vous devez être connecté.');

/** The reader's own lock (two-key form): the keep's count and insert, and the account deletion's removal. */
const lockReader = (tx: Prisma.TransactionClient, userId: string) =>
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

  /** The reader's kept copies, newest first (a copy deleted by its shop is gone with its row). */
  async list(userId: string): Promise<ListingCopyDto[]> {
    const rows = await this.prisma.shelfItem.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { listingId: 'asc' }],
      select: { listingId: true },
    });
    return this.catalog.copies(rows.map((row) => row.listingId));
  }

  /** Whether the reader keeps `listingId` (an unknown one is simply not kept). */
  async isKept(userId: string, listingId: string): Promise<boolean> {
    const row = await this.prisma.shelfItem.findUnique({
      where: { userId_listingId: { userId, listingId } },
      select: { userId: true },
    });
    return row !== null;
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
    // A copy of a shop not approved is 404 like an unknown one, kept already or not (story 03-01).
    if (!(await this.catalog.isReachable(listingId))) throw listingNotFound();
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
        await tx.shelfItem.create({ data: { userId, listingId } });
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
