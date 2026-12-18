import { HttpStatus, Injectable, Module } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { ImageHost } from '../common/images/image-host.js';
import { ImagesModule } from '../common/images/images.module.js';
import { Prisma } from '../generated/prisma/client.js';
import { ATTACH_WITHIN_MS } from './listing-photos.js';

const photoNotAvailable = () =>
  new ApiError(HttpStatus.BAD_REQUEST, 'PHOTO_NOT_AVAILABLE', 'Cette photo n’est plus disponible. Retirez-la et envoyez-la de nouveau.');

/** Whose upload a dispute photo must be: the reader's own (`userId`) or the order's shop's (`storeId`). */
export type DisputePhotoOwner = { userId: string } | { storeId: string };

/**
 * A dispute message's photos (story 09-04), for `disputes`, which never talks to Cloudinary itself
 * (rule `images-via-listings-only`), as `RequestPhotos` serves `requests`. Each id must be the
 * party's own ready upload, sent after `notBefore` (the server's date of the handover: a photo of the
 * books taken before they were handed over is no proof) and within the upload's day, on no listing,
 * draft, request nor other dispute message; locked (`FOR UPDATE`) for the message's transaction, so
 * two messages never take the same one. Otherwise 400 `PHOTO_NOT_AVAILABLE`, one answer for every case
 * (unknown, another party's, pending, too old, taken). Answers the delivery URLs in the order given.
 */
@Injectable()
export class DisputePhotos {
  constructor(private readonly host: ImageHost) {}

  async take(
    tx: Prisma.TransactionClient,
    owner: DisputePhotoOwner,
    uploadIds: readonly string[],
    notBefore: Date,
    now = new Date(),
  ): Promise<Array<{ uploadId: string; url: string }>> {
    if (uploadIds.length === 0) return [];
    if (new Set(uploadIds).size !== uploadIds.length) throw photoNotAvailable();
    const ownedBy = 'storeId' in owner ? Prisma.sql`u."storeId" = ${owner.storeId}::uuid` : Prisma.sql`u."userId" = ${owner.userId}::uuid`;
    const since = new Date(Math.max(notBefore.getTime(), now.getTime() - ATTACH_WITHIN_MS));
    const rows = await tx.$queryRaw<Array<{ id: string; publicId: string; version: bigint | null }>>(Prisma.sql`
      SELECT u."id", u."publicId", u."version" FROM "PhotoUpload" u
      WHERE u."id" IN (${Prisma.join(uploadIds.map((id) => Prisma.sql`${id}::uuid`))})
        AND ${ownedBy} AND u."status" = 'READY' AND u."createdAt" >= ${since}
        AND NOT EXISTS (SELECT 1 FROM "ListingPhoto" p WHERE p."uploadId" = u."id")
        AND NOT EXISTS (SELECT 1 FROM "ListingDraft" d WHERE d."photoUploadIds" @> ARRAY[u."id"])
        AND NOT EXISTS (SELECT 1 FROM "BookRequest" r WHERE r."photoUploadId" = u."id")
        AND NOT EXISTS (SELECT 1 FROM "DisputePhoto" x WHERE x."uploadId" = u."id")
      ORDER BY u."id"
      FOR UPDATE OF u`);
    const byId = new Map(rows.map((row) => [row.id, row]));
    return uploadIds.map((id) => {
      const row = byId.get(id);
      if (!row || row.version === null) throw photoNotAvailable();
      return { uploadId: id, url: this.host.url(row.publicId, Number(row.version)) };
    });
  }
}

/** `DisputePhotos` alone, for `DisputesModule` (without the listings' routes). */
@Module({ imports: [ImagesModule], providers: [DisputePhotos], exports: [DisputePhotos] })
export class DisputePhotosModule {}

/**
 * The photos each copy shows now (story 09-04: the shop's view of a dispute puts the reader's photos
 * beside the copy's own), in their order; a copy deleted since has none. Read only.
 */
export async function copyPhotoUrls(db: Pick<Prisma.TransactionClient, 'listingPhoto'>, listingIds: readonly string[]): Promise<Map<string, string[]>> {
  const photos = new Map<string, string[]>();
  if (listingIds.length === 0) return photos;
  const rows = await db.listingPhoto.findMany({
    where: { listingId: { in: [...listingIds] } },
    orderBy: [{ listingId: 'asc' }, { position: 'asc' }],
    select: { listingId: true, url: true },
  });
  for (const row of rows) photos.set(row.listingId, [...(photos.get(row.listingId) ?? []), row.url]);
  return photos;
}
