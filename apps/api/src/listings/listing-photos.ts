import { HttpStatus, type Logger } from '@nestjs/common';
import { ImageHostUnavailable } from '../common/images/cloudinary-client.js';
import type { ImageHost } from '../common/images/image-host.js';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import { PHOTOS_MAX } from './listing-rules.js';

/**
 * How long a ready upload may wait for its listing (story 04-03): the daily cleanup destroys
 * the ones never attached after 24 h, so a listing takes them only within 23 h. The hour between
 * keeps a listing from taking an upload the cleanup is destroying at that moment. It is also far
 * beyond a signed ticket's life at Cloudinary (one hour): a removed upload's row stays until then.
 */
export const UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;
export const ATTACH_WITHIN_MS = UPLOAD_TTL_MS - 60 * 60 * 1000;

export const photoRequired = () =>
  new ApiError(HttpStatus.BAD_REQUEST, 'PHOTO_REQUIRED', 'Ajoutez au moins une photo du livre pour le publier : les lecteurs achètent sur photo.');
const picturesTooMany = () =>
  new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', `${PHOTOS_MAX} photos au plus, couverture comprise.`, [
    { field: 'photoUploadIds', rules: ['picturesWithCover'], limits: { max: PHOTOS_MAX } },
  ]);

/**
 * Where a copy's kept edition cover stands for its pictures (story 15-08): FOUND (in the catalogue,
 * or fetched and held as a candidate), KEPT (the box kept on an edition with an ISBN, the cover not
 * found: queued, failed, none, taken down; it may still arrive, so it takes one of the 6 places,
 * criterion 8 « whatever the cover's state »), NONE (not kept, or no ISBN: no cover can come).
 */
export type CoverCount = 'FOUND' | 'KEPT' | 'NONE';

/** The pictures a copy counts toward the 6 (story 15-08): its photos, plus a kept cover whatever its state. */
export function pictureCount(photos: number, cover: CoverCount): number {
  return photos + (cover === 'NONE' ? 0 : 1);
}

/**
 * Whether `total` pictures are refused for a copy that counted `before` (0: a new copy): past
 * `PHOTOS_MAX` only when the total grows (review P3). One rule for the publication and the draft.
 */
export function overPicturesCap(total: number, before: number): boolean {
  return total > PHOTOS_MAX && total > before;
}

/**
 * A copy's pictures (story 15-01, owner 13/12: « Donc on a entre 1 et 6 »): its `photos` plus its
 * edition's cover when the seller keeps it, at most `PHOTOS_MAX` in all (400 `VALIDATION_FAILED` on
 * `photoUploadIds`, rule `picturesWithCover`), and at least one to publish (400 `PHOTO_REQUIRED`).
 * Story 15-08: a kept cover counts toward the minimum only when FOUND, and toward the maximum
 * whatever its state (FOUND or KEPT), so the copy never goes past 6 when the cover arrives. A draft may have none.
 * Story 11-05: its table-of-contents photo (`tableOfContents`) counts toward the 6 too, never as
 * the one a public copy needs.
 * `before`, the copy's pictures before the write (`pictureCount`), for `overPicturesCap`: so a copy that reached 7 because its kept cover was found after
 * its 6 photos is never stuck: it can still be edited, published and lose a photo.
 */
export function checkPictures(publish: boolean, photos: number, cover: CoverCount, before = 0, tableOfContents = 0): void {
  const total = pictureCount(photos, cover) + tableOfContents;
  if (overPicturesCap(total, before)) throw picturesTooMany();
  if (publish && photos + (cover === 'FOUND' ? 1 : 0) === 0) throw photoRequired();
}

/** What a copy's photo shows (story 11-05): `ListingPhoto.kind`. */
export const TABLE_OF_CONTENTS = 'TABLE_OF_CONTENTS';

const photosUnavailable = () =>
  new ApiError(HttpStatus.BAD_REQUEST, 'PHOTO_NOT_AVAILABLE', 'Une des photos n’est plus disponible. Retirez-la et envoyez-la de nouveau.');

export const mainPhotoNotInPhotos = () =>
  new ApiError(HttpStatus.BAD_REQUEST, 'MAIN_PHOTO_NOT_IN_PHOTOS', 'La photo principale doit être l’une des photos du livre.');

export type AttachablePhoto = { uploadId: string; url: string };

/**
 * The copy's main photo choice (story 15-02) once its photos are `uploadIds`: `chosen` when given
 * (one of them, else 400 `MAIN_PHOTO_NOT_IN_PHOTOS`), null for no choice. `kept` is the current
 * choice on an edit that leaves `chosen` out: it stays while its photo stays, and is cleared when
 * its photo is removed (never handed to another photo: the first is the fallback by rule).
 */
export function mainChoice(uploadIds: readonly string[], chosen: string | null | undefined, kept: string | null = null): string | null {
  if (chosen === undefined) return kept !== null && uploadIds.includes(kept) ? kept : null;
  if (chosen === null) return null;
  if (!uploadIds.includes(chosen)) throw mainPhotoNotInPhotos();
  return chosen;
}

/**
 * The copy's main photo URL (`Listing.photoUrl`, story 15-02): the chosen one, else the first by position;
 * none: null. The table of contents `tableOfContents` (story 11-05) is never the fallback: it is the main
 * photo only when the seller picks it, so a copy with only its kept cover and its table of contents has none.
 */
export function mainPhotoUrl(photos: readonly AttachablePhoto[], mainUploadId: string | null, tableOfContents: string | null = null): string | null {
  const chosen = mainUploadId === null ? undefined : photos.find((photo) => photo.uploadId === mainUploadId);
  return chosen?.url ?? photos.find((photo) => photo.uploadId !== tableOfContents)?.url ?? null;
}

/**
 * The photos `uploadIds` in their order, each a ready upload of the shop `storeId`, recent, and on
 * no listing yet; otherwise 400 `PHOTO_NOT_AVAILABLE` (an unknown upload, another shop's, a
 * pending one, an attached one: one answer, nothing revealed). Rows are locked (`FOR UPDATE`) for
 * the transaction: two listings asking the same upload at once are served one after the other,
 * and the second is refused. `held` (story 15-06): uploads the draft being published holds, taken
 * whatever their age (the daily cleanup leaves an upload a draft holds).
 */
export async function attachablePhotos(
  tx: Prisma.TransactionClient,
  host: ImageHost,
  storeId: string,
  uploadIds: readonly string[],
  now = new Date(),
  held: readonly string[] = [],
): Promise<AttachablePhoto[]> {
  if (uploadIds.length === 0) return [];
  const recent = Prisma.sql`u."createdAt" > ${new Date(now.getTime() - ATTACH_WITHIN_MS)}`;
  const fresh = held.length ? Prisma.sql`(${recent} OR u."id" IN (${Prisma.join(held.map((id) => Prisma.sql`${id}::uuid`))}))` : recent;
  const rows = await tx.$queryRaw<Array<{ id: string; publicId: string; version: bigint | null }>>(Prisma.sql`
    SELECT u."id", u."publicId", u."version"
    FROM "PhotoUpload" u
    WHERE u."id" IN (${Prisma.join(uploadIds.map((id) => Prisma.sql`${id}::uuid`))})
      AND u."storeId" = ${storeId}::uuid
      AND u."status" = 'READY'
      AND ${fresh}
    ORDER BY u."id"
    FOR UPDATE`);
  if (rows.length !== uploadIds.length) throw photosUnavailable();
  const attached = await tx.listingPhoto.count({ where: { uploadId: { in: [...uploadIds] } } });
  if (attached > 0) throw photosUnavailable();
  const byId = new Map(rows.map((row) => [row.id, row]));
  return uploadIds.map((id) => {
    const row = byId.get(id)!;
    return { uploadId: id, url: host.url(row.publicId, Number(row.version)) };
  });
}

/**
 * Destroys at Cloudinary an asset whose upload is already marked DISCARDED (best effort): a
 * failure, or no Cloudinary at all, is left to the daily cleanup, which destroys it again.
 */
export async function destroyDiscarded(host: ImageHost, publicId: string, logger: Logger): Promise<void> {
  if (!host.available) return;
  try {
    await host.destroy(publicId);
  } catch (error) {
    if (!(error instanceof ImageHostUnavailable)) throw error;
    logger.warn('Photo upload not destroyed: left for the daily cleanup');
  }
}
