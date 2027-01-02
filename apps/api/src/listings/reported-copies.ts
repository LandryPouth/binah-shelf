import { COPY_PICTURE_URL } from '../catalog/public/index.js';
import { Prisma } from '../generated/prisma/client.js';
import type {
  BookCondition,
  ListingStatus,
} from '../generated/prisma/enums.js';
import { approvedShop } from '../shops/public/index.js';

/*
 * What `moderation`'s reports (story 10-05) read of a copy, written here because `Listing` is
 * this module's: whether a reader may report it, and what the guichet's « Signalement » row shows.
 * Reads only: `moderation` writes its own `ListingReport` rows and removes a copy through
 * `ListingModerationService` (10-04).
 */

type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** A copy a reader may report: on sale in an approved shop. `ownerId` is its shop's owner (who may not report it). */
export type ReportableCopy = { id: string; ownerId: string | null };

/**
 * The copy `listingId` when a visitor can see it — PUBLISHED, in an approved shop (a suspended or
 * pending shop's copies are on no page) — its row locked `FOR SHARE` inside `tx`, so the owner's
 * removal or the seller's withdrawal waits for the report being written; else null (a draft, a
 * withdrawn or removed copy, an unknown id: the same 404 for each).
 */
export async function reportableCopy(
  tx: Db,
  listingId: string,
): Promise<ReportableCopy | null> {
  const [row] = await tx.$queryRaw<ReportableCopy[]>(Prisma.sql`
    SELECT l."id", s."ownerId"
    FROM "Listing" l
    JOIN "Store" s ON s."id" = l."storeId"
    WHERE l."id" = ${listingId}::uuid AND l."status" = 'PUBLISHED'::"ListingStatus" AND ${approvedShop()}
    FOR SHARE OF l`);
  return row ?? null;
}

/** What the guichet's « Signalement » row shows of a reported copy: public facts only, and its status now. */
export type ReportedCopy = {
  id: string;
  status: ListingStatus;
  title: string;
  author: string | null;
  bookSlug: string;
  storeId: string;
  shopName: string;
  shopSlug: string;
  condition: BookCondition;
  priceXaf: number;
  /** Its main photo (else the edition's cover its seller kept), as the book page's row. */
  photoUrl: string | null;
  /** Its photos in order (at most 6), for the row's thumbnails. */
  photos: string[];
};

/** The copies `ids` (whatever their status: a withdrawn or removed one still has its open reports), by id. */
export async function reportedCopies(
  db: Db,
  ids: string[],
): Promise<Map<string, ReportedCopy>> {
  if (ids.length === 0) return new Map();
  const rows = await db.$queryRaw<ReportedCopy[]>(Prisma.sql`
    SELECT l."id", l."status"::text AS "status", b."title", b."author", b."slug" AS "bookSlug",
           s."id" AS "storeId", s."name" AS "shopName", s."slug" AS "shopSlug", l."condition"::text AS "condition", l."priceXaf",
           ${COPY_PICTURE_URL} AS "photoUrl",
           COALESCE((SELECT array_agg(p."url" ORDER BY p."position") FROM "ListingPhoto" p WHERE p."listingId" = l."id"), '{}') AS "photos"
    FROM "Listing" l
    JOIN "Book" b ON b."id" = l."bookId"
    JOIN "Store" s ON s."id" = l."storeId"
    WHERE l."id" = ANY(${ids}::uuid[])`);
  return new Map(rows.map((row) => [row.id, row]));
}
