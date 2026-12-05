import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ImageHostUnavailable, type AssetReport } from '../common/images/cloudinary-client.js';
import { ImageHost, imagesNotConfigured } from '../common/images/image-host.js';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import type { SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedShop } from '../shops/public/index.js';
import { PHOTO_BYTES_MAX, PHOTO_FORMATS, PHOTO_SIDE_MAX } from './listing-rules.js';
import type { ConfirmPhotoUploadDto, PhotoUploadDto, PhotoUploadTicketDto, PhotoUploadsAvailabilityDto } from './photo-uploads.dto.js';

/**
 * What one shop may ask (story 04-03, review round 1): one seller cannot fill the account nor
 * spend Cloudinary's Admin API budget (500 reads an hour for the whole account, one per confirm).
 * Every row counts, removed and refused ones too: their signed ticket stays usable for an hour.
 */
export const UPLOADS_PER_HOUR = 60;
export const UPLOADS_PER_DAY = 150;
/** Uploads on no listing yet (pending, ready or removed, until the daily cleanup): five listings' worth. */
export const UNATTACHED_UPLOADS_MAX = 30;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const uploadNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'UPLOAD_NOT_FOUND', 'Cette photo est introuvable.');
const notVerified = () =>
  new ApiError(HttpStatus.BAD_REQUEST, 'UPLOAD_NOT_VERIFIED', 'Cette photo n’a pas pu être vérifiée. Envoyez-la de nouveau.');
const hostUnavailable = () =>
  new ApiError(HttpStatus.SERVICE_UNAVAILABLE, 'IMAGES_UNAVAILABLE', 'Le service des photos ne répond pas. Réessayez dans un instant.');

/** Why Cloudinary's report refuses a verified upload, or null when it is fine. */
function refusal(host: ImageHost, publicId: string, version: number, report: AssetReport): ApiError | null {
  if (report.publicId !== publicId || report.version !== version || !host.inFolder(report)) return notVerified();
  if (!(PHOTO_FORMATS as readonly string[]).includes(report.format.toLowerCase()))
    return new ApiError(HttpStatus.BAD_REQUEST, 'PHOTO_FORMAT_REFUSED', 'Format refusé : JPEG, PNG, WebP ou HEIC.');
  if (report.bytes > PHOTO_BYTES_MAX) return new ApiError(HttpStatus.BAD_REQUEST, 'PHOTO_TOO_LARGE', 'Photo trop lourde : 10 Mo au plus.');
  // The preset limits each side to 2000 px: bigger was not sent through it.
  if (report.width > PHOTO_SIDE_MAX || report.height > PHOTO_SIDE_MAX) return notVerified();
  return null;
}

/**
 * A copy's photos, sent by the seller's browser straight to Cloudinary (story 04-03): the API
 * signs the upload (`create`), then trusts it only once Cloudinary's signed answer verifies and
 * Cloudinary's own report says size, format and folder (`confirm`). Every action works on the
 * caller's approved shop's uploads; another shop's upload is « introuvable ».
 */
@Injectable()
export class PhotoUploadsService {
  private readonly logger = new Logger(PhotoUploadsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly host: ImageHost,
  ) {}

  availability(): PhotoUploadsAvailabilityDto {
    return { available: this.host.available, maxBytes: PHOTO_BYTES_MAX, formats: [...PHOTO_FORMATS] };
  }

  /**
   * A pending upload of the caller's approved shop and its signed parameters, within the shop's
   * limits: `UPLOADS_PER_HOUR` an hour, `UPLOADS_PER_DAY` a day, `UNATTACHED_UPLOADS_MAX` on no
   * listing (counted under a per-shop lock, so parallel asks cannot pass them together).
   */
  create(user: SessionUser, now = new Date()): Promise<PhotoUploadTicketDto> {
    if (!this.host.available) throw imagesNotConfigured();
    return this.prisma.$transaction(async (tx) => {
      const shop = await ownApprovedShop(tx, user.id);
      await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext('photo-uploads:' || ${shop.id}))`);
      const since = (ms: number) => ({ storeId: shop.id, createdAt: { gt: new Date(now.getTime() - ms) } });
      if ((await tx.photoUpload.count({ where: since(HOUR_MS) })) >= UPLOADS_PER_HOUR)
        throw new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'TOO_MANY_UPLOADS', 'Trop de photos envoyées en une heure : réessayez plus tard.');
      if ((await tx.photoUpload.count({ where: since(DAY_MS) })) >= UPLOADS_PER_DAY)
        throw new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'TOO_MANY_UPLOADS', 'Trop de photos envoyées aujourd’hui : réessayez demain.');
      if ((await tx.photoUpload.count({ where: { storeId: shop.id, listingPhoto: null } })) >= UNATTACHED_UPLOADS_MAX)
        throw new ApiError(
          HttpStatus.TOO_MANY_REQUESTS,
          'TOO_MANY_UPLOADS',
          'Trop de photos envoyées sans être publiées : publiez vos livres en cours, ou réessayez demain.',
        );
      const name = randomUUID();
      const upload = await tx.photoUpload.create({ data: { storeId: shop.id, publicId: this.host.publicIdFor(name), createdAt: now } });
      return { id: upload.id, ...this.host.signUpload(name, now.getTime()) };
    });
  }

  /**
   * Marks the caller's upload ready once (1) Cloudinary's answer signature verifies for the
   * public id the API chose, and (2) Cloudinary's report puts it in the listings' folder, as a
   * JPEG, PNG, WebP or HEIC of 10 MB at most, 2000 px a side at most. A refused upload is marked
   * DISCARDED, then its asset destroyed (the daily cleanup destroys it again later). Confirming a
   * ready upload again, or twice at once, answers it unchanged; a removed one is « introuvable ».
   */
  async confirm(user: SessionUser, id: string, dto: ConfirmPhotoUploadDto): Promise<PhotoUploadDto> {
    if (!this.host.available) throw imagesNotConfigured();
    const upload = await this.own(user, id);
    if (upload.status === 'DISCARDED') throw uploadNotFound();
    if (!this.host.verify(upload.publicId, dto.version, dto.signature)) throw notVerified();
    if (upload.status === 'READY') return this.readyAs(upload, dto.version);
    let report: AssetReport | null;
    try {
      report = await this.host.read(upload.publicId);
    } catch (error) {
      if (error instanceof ImageHostUnavailable) throw hostUnavailable();
      throw error;
    }
    if (!report) throw notVerified();
    const refused = refusal(this.host, upload.publicId, dto.version, report);
    if (refused) {
      const marked = await this.prisma.photoUpload.updateMany({
        where: { id: upload.id, status: 'PENDING' },
        data: { status: 'DISCARDED', discardedAt: new Date() },
      });
      if (marked.count > 0) await this.destroy(upload.publicId);
      throw refused;
    }
    const marked = await this.prisma.photoUpload.updateMany({
      where: { id: upload.id, status: 'PENDING' },
      data: {
        status: 'READY',
        bytes: report.bytes,
        format: report.format.toLowerCase(),
        width: report.width,
        height: report.height,
        version: BigInt(report.version),
        readyAt: new Date(),
      },
    });
    // Changed meanwhile: another confirm of the same upload (answer it), or a removal (404).
    if (marked.count === 0) {
      const current = await this.prisma.photoUpload.findUnique({ where: { id: upload.id } });
      if (current?.status !== 'READY') throw uploadNotFound();
      return this.readyAs(current, dto.version);
    }
    return { id: upload.id, url: this.host.url(upload.publicId, report.version), width: report.width, height: report.height };
  }

  /**
   * « Retirer » a photo not yet on a listing. The row is never deleted here: its signed ticket
   * stays usable for an hour, so it is marked DISCARDED (it keeps counting in the shop's limits,
   * and a listing cannot take it) and the daily cleanup destroys the asset again after the ticket
   * expired, catching a late upload. The row is locked first (`FOR UPDATE`, like a listing taking
   * it): a removal and a listing at once are served one after the other, and the second refused.
   * Then the asset is destroyed (best effort).
   */
  async discard(user: SessionUser, id: string): Promise<void> {
    if (!this.host.available) throw imagesNotConfigured();
    const publicId = await this.prisma.$transaction(async (tx) => {
      const shop = await ownApprovedShop(tx, user.id);
      const [row] = await tx.$queryRaw<Array<{ publicId: string }>>(Prisma.sql`
        SELECT "publicId" FROM "PhotoUpload" WHERE "id" = ${id}::uuid AND "storeId" = ${shop.id}::uuid FOR UPDATE`);
      if (!row) throw uploadNotFound();
      if ((await tx.listingPhoto.count({ where: { uploadId: id } })) > 0)
        throw new ApiError(HttpStatus.CONFLICT, 'PHOTO_ATTACHED', 'Cette photo est déjà sur un livre.');
      await tx.photoUpload.updateMany({ where: { id, status: { not: 'DISCARDED' } }, data: { status: 'DISCARDED', discardedAt: new Date() } });
      return row.publicId;
    });
    await this.destroy(publicId);
  }

  /** Destroys an asset already marked DISCARDED; a failure is left to the daily cleanup. */
  private async destroy(publicId: string): Promise<void> {
    try {
      await this.host.destroy(publicId);
    } catch (error) {
      if (!(error instanceof ImageHostUnavailable)) throw error;
      this.logger.warn('Photo upload not destroyed: left for the daily cleanup');
    }
  }

  /** The caller's approved shop's upload `id`, or 404 (another shop's upload is not revealed). */
  private async own(user: SessionUser, id: string) {
    const shop = await this.prisma.$transaction((tx) => ownApprovedShop(tx, user.id));
    const upload = await this.prisma.photoUpload.findFirst({ where: { id, storeId: shop.id } });
    if (!upload) throw uploadNotFound();
    return upload;
  }

  /** A ready upload's answer, for the version it was confirmed with only. */
  private readyAs(
    upload: { id: string; publicId: string; version: bigint | null; width: number | null; height: number | null },
    version: number,
  ): PhotoUploadDto {
    if (upload.version !== BigInt(version)) throw notVerified();
    return { id: upload.id, url: this.host.url(upload.publicId, version), width: upload.width ?? 0, height: upload.height ?? 0 };
  }
}
