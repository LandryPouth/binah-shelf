import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import { COPY_PICTURE_URL } from '../catalog/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { onceMoreIfCrossed } from '../common/errors/crossed-transaction.js';
import { Prisma } from '../generated/prisma/client.js';
import type {
  BookCondition,
  ListingStatus,
} from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Same bounds as the shop's suspension (story 10-03): the reason is one short paragraph. */
export const REMOVAL_REASON_MIN = 5;
export const REMOVAL_REASON_MAX = 300;
/** The guichet's « Catalogue »: this many copies, then a cursor (spec: 20 a page). */
export const MODERATION_PAGE = 20;
/** The search's longest text. */
export const MODERATION_SEARCH_MAX = 80;

/** The journal's codes (10-02 shows them under « Modération »). */
export const LISTING_REMOVED = 'LISTING_REMOVED';
export const LISTING_RESTORED = 'LISTING_RESTORED';

/** The statuses a removed copy may come back to: what it was when removed. */
const RESTORABLE: readonly ListingStatus[] = [
  'DRAFT',
  'PUBLISHED',
  'WITHDRAWN',
];

const notFound = () =>
  new ApiError(
    HttpStatus.NOT_FOUND,
    'LISTING_NOT_FOUND',
    'Cet exemplaire est introuvable.',
  );
const invalidCursor = () =>
  new ApiError(
    HttpStatus.BAD_REQUEST,
    'INVALID_CURSOR',
    'Cette suite d’exemplaires n’est plus valable : rechargez la page.',
  );

/** Why and when the owner removed a copy: its last `LISTING_REMOVED` line. */
export type Removal = { reason: string; removedAt: Date };

/** A copy after a removal or a restoration (or as it already was). */
export type ModeratedListing = { id: string; status: ListingStatus };

/** One row of the guichet's « Catalogue »: public copy facts only, and, once removed, why. */
export type ModerationRow = {
  id: string;
  status: ListingStatus;
  title: string;
  author: string | null;
  bookSlug: string;
  shopName: string;
  shopSlug: string;
  condition: BookCondition;
  priceXaf: number;
  photoUrl: string | null;
  removal: Removal | null;
};

/** `online`: PUBLISHED (the default); `removed`: REMOVED. */
export type ModerationQuery = {
  q?: string;
  storeId?: string;
  status?: 'online' | 'removed';
  cursor?: string;
};

/**
 * The last `LISTING_REMOVED` line of each copy of `listingIds`: why and when the owner removed it.
 * Read through `audit/public` (the reason lives in the journal only), inside `tx` when given.
 */
export async function removalsOf(
  audit: AuditService,
  tx: Prisma.TransactionClient | undefined,
  listingIds: string[],
): Promise<Map<string, Removal>> {
  const lines = await audit.history(
    'Listing',
    listingIds,
    [LISTING_REMOVED],
    tx,
  );
  // Oldest first: the last line of each copy wins.
  return new Map(
    lines.map((line) => [
      line.subjectId,
      { reason: line.reason ?? '', removedAt: line.createdAt },
    ]),
  );
}

/** The status kept in a `LISTING_REMOVED` line's `before`; null when the line holds none we know. */
function statusBefore(before: Prisma.JsonValue): ListingStatus | null {
  if (!before || typeof before !== 'object' || Array.isArray(before))
    return null;
  const status = (before as Record<string, unknown>).status;
  return typeof status === 'string' &&
    (RESTORABLE as readonly string[]).includes(status)
    ? (status as ListingStatus)
    : null;
}

/** The cursor is the last row's creation date and id, base64url JSON; anything else is not ours. */
function encodeCursor(row: { createdAt: Date; id: string }): string {
  return Buffer.from(
    JSON.stringify([row.createdAt.toISOString(), row.id]),
  ).toString('base64url');
}
function decodeCursor(raw: string): { createdAt: Date; id: string } | null {
  try {
    const value: unknown = JSON.parse(
      Buffer.from(raw, 'base64url').toString('utf8'),
    );
    if (!Array.isArray(value) || value.length !== 2) return null;
    const [at, id] = value as unknown[];
    if (
      typeof at !== 'string' ||
      typeof id !== 'string' ||
      !/^[0-9a-f-]{36}$/i.test(id)
    )
      return null;
    const createdAt = new Date(at);
    return Number.isNaN(createdAt.getTime()) ? null : { createdAt, id };
  } catch {
    return null;
  }
}

/**
 * The owner removes a copy that misleads buyers and may restore it (story 10-04). A removed copy is
 * `REMOVED`: every public read asks for PUBLISHED (`in-stock-copies.ts`, the stock summary), so it
 * leaves search, the book page and the storefront with nothing else to filter; every seller write
 * refuses it (`listingRemoved`). Its stock is never touched: quantity, held and sold stay, so a
 * hold in progress finishes as it is (epic 05's `StockHolds`).
 *
 * Each change locks the copy's row (`FOR UPDATE`), so two clicks at once write one change and one
 * journal line; doing it again is the same state, without a line. The status it had is kept in the
 * `LISTING_REMOVED` line's `before` and read back by the restoration, in its transaction.
 */
@Injectable()
export class ListingModerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * DRAFT, PUBLISHED or WITHDRAWN → REMOVED; already REMOVED: unchanged, no line. `alongside` runs in
   * the same transaction once the copy's row is locked, whatever its status (story 10-05: the copy's
   * reports closed with its removal); its error rolls the removal back.
   */
  remove(
    listingId: string,
    adminId: string,
    reason: string,
    alongside?: (tx: Prisma.TransactionClient) => Promise<void>,
  ): Promise<ModeratedListing> {
    return this.inTransaction(async (tx) => {
      const status = await this.lock(tx, listingId);
      await alongside?.(tx);
      if (status === 'REMOVED') return { id: listingId, status };
      await tx.listing.update({
        where: { id: listingId },
        data: { status: 'REMOVED' },
      });
      await this.audit.record(tx, {
        actorId: adminId,
        action: 'LISTING_REMOVED',
        subjectType: 'Listing',
        subjectId: listingId,
        reason,
        before: { status },
        after: { status: 'REMOVED' },
      });
      return { id: listingId, status: 'REMOVED' };
    });
  }

  /**
   * REMOVED → the status it had when last removed (a copy its seller had withdrawn goes back to
   * WITHDRAWN); not REMOVED: unchanged, no line. Public again only if PUBLISHED, in stock, and its
   * shop approved: a suspended shop (10-03) keeps it hidden.
   */
  restore(
    listingId: string,
    adminId: string,
    reason: string,
  ): Promise<ModeratedListing> {
    return this.inTransaction(async (tx) => {
      const status = await this.lock(tx, listingId);
      if (status !== 'REMOVED') return { id: listingId, status };
      const lines = await this.audit.history(
        'Listing',
        [listingId],
        [LISTING_REMOVED],
        tx,
      );
      // No line we can read (a copy removed by hand in the database): back to the seller, withdrawn.
      const back =
        statusBefore(lines[lines.length - 1]?.before ?? null) ?? 'WITHDRAWN';
      await tx.listing.update({
        where: { id: listingId },
        data: { status: back },
      });
      await this.audit.record(tx, {
        actorId: adminId,
        action: 'LISTING_RESTORED',
        subjectType: 'Listing',
        subjectId: listingId,
        reason,
        before: { status: 'REMOVED' },
        after: { status: back },
      });
      return { id: listingId, status: back };
    });
  }

  /**
   * The guichet's « Catalogue »: `online` (PUBLISHED, the default) or `removed` copies, newest
   * first (then by id), `MODERATION_PAGE` a page; `q` matches the book's title or author or the
   * shop's name, without case or accents; `storeId` keeps one shop's. Every value is bound.
   */
  async list(
    query: ModerationQuery,
  ): Promise<{ items: ModerationRow[]; nextCursor: string | null }> {
    const after =
      query.cursor === undefined ? null : decodeCursor(query.cursor);
    if (query.cursor !== undefined && !after) throw invalidCursor();
    const status: ListingStatus =
      query.status === 'removed' ? 'REMOVED' : 'PUBLISHED';
    const q = query.q?.trim();
    const like = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
    const rows = await this.prisma.$queryRaw<
      Array<Omit<ModerationRow, 'removal'> & { createdAt: Date }>
    >(Prisma.sql`
      SELECT l."id", l."status"::text AS "status", b."title", b."author", b."slug" AS "bookSlug",
             s."name" AS "shopName", s."slug" AS "shopSlug", l."condition"::text AS "condition",
             l."priceXaf", ${COPY_PICTURE_URL} AS "photoUrl", l."createdAt"
      FROM "Listing" l
      JOIN "Book" b ON b."id" = l."bookId"
      JOIN "Store" s ON s."id" = l."storeId"
      WHERE l."status" = ${status}::"ListingStatus"
        ${query.storeId ? Prisma.sql`AND l."storeId" = ${query.storeId}::uuid` : Prisma.empty}
        ${
          like
            ? Prisma.sql`AND (unaccent(lower(b."title")) LIKE unaccent(lower(${like}))
                 OR unaccent(lower(coalesce(b."author", ''))) LIKE unaccent(lower(${like}))
                 OR unaccent(lower(s."name")) LIKE unaccent(lower(${like})))`
            : Prisma.empty
        }
        ${after ? Prisma.sql`AND (l."createdAt", l."id") < (${after.createdAt}, ${after.id}::uuid)` : Prisma.empty}
      ORDER BY l."createdAt" DESC, l."id" DESC
      LIMIT ${MODERATION_PAGE + 1}`);
    const page = rows.slice(0, MODERATION_PAGE);
    const last = page[page.length - 1];
    const removals =
      status === 'REMOVED'
        ? await removalsOf(
            this.audit,
            undefined,
            page.map((row) => row.id),
          )
        : new Map<string, Removal>();
    return {
      items: page.map(({ createdAt: _createdAt, ...row }) => ({
        ...row,
        removal: removals.get(row.id) ?? null,
      })),
      nextCursor:
        rows.length > MODERATION_PAGE && last ? encodeCursor(last) : null,
    };
  }

  /** A status change rewrites the book's stock summary (triggers of 05-03): a deadlock with an order or a stock change is retried once. */
  private inTransaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return onceMoreIfCrossed(() => this.prisma.$transaction(work));
  }

  /** The copy's status, its row locked `FOR UPDATE`; else 404 `LISTING_NOT_FOUND`. */
  private async lock(
    tx: Prisma.TransactionClient,
    listingId: string,
  ): Promise<ListingStatus> {
    const [row] = await tx.$queryRaw<{ status: ListingStatus }[]>(Prisma.sql`
      SELECT "status"::text AS "status" FROM "Listing" WHERE "id" = ${listingId}::uuid FOR UPDATE`);
    if (!row) throw notFound();
    return row.status;
  }
}
