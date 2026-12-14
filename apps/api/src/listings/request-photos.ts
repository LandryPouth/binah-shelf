import { HttpStatus, Injectable, Module } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { ImageHost } from '../common/images/image-host.js';
import { ImagesModule } from '../common/images/images.module.js';
import { Prisma } from '../generated/prisma/client.js';
import { ATTACH_WITHIN_MS } from './listing-photos.js';

const photoNotAvailable = () =>
  new ApiError(HttpStatus.BAD_REQUEST, 'PHOTO_NOT_AVAILABLE', 'Cette photo n’est plus disponible. Retirez-la et envoyez-la de nouveau.');

/**
 * A request's cover (story 11-04), for `requests`, which never talks to Cloudinary itself (rule
 * `images-via-listings-only`): the reader's own ready upload, recent, on no listing and no
 * request, locked (`FOR UPDATE`) for the request's transaction, so two posts never take the same
 * one; otherwise 400 `PHOTO_NOT_AVAILABLE` (unknown, another reader's, pending, taken: one answer).
 */
@Injectable()
export class RequestPhotos {
  constructor(private readonly host: ImageHost) {}

  async take(tx: Prisma.TransactionClient, userId: string, uploadId: string, now = new Date()): Promise<{ uploadId: string; url: string }> {
    const [row] = await tx.$queryRaw<Array<{ publicId: string; version: bigint | null }>>(Prisma.sql`
      SELECT u."publicId", u."version" FROM "PhotoUpload" u
      WHERE u."id" = ${uploadId}::uuid AND u."userId" = ${userId}::uuid AND u."status" = 'READY'
        AND u."createdAt" > ${new Date(now.getTime() - ATTACH_WITHIN_MS)}
      FOR UPDATE`);
    if (!row || row.version === null) throw photoNotAvailable();
    if ((await tx.bookRequest.count({ where: { photoUploadId: uploadId } })) > 0) throw photoNotAvailable();
    return { uploadId, url: this.host.url(row.publicId, Number(row.version)) };
  }
}

/** `RequestPhotos` alone, for `RequestsModule` (without the listings' routes). */
@Module({ imports: [ImagesModule], providers: [RequestPhotos], exports: [RequestPhotos] })
export class RequestPhotosModule {}
