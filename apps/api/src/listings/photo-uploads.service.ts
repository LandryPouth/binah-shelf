import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ImageHostUnavailable, type AssetReport } from '../common/images/cloudinary-client.js';
import { ImageHost, imagesNotConfigured } from '../common/images/image-host.js';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import type { SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedShop } from '../shops/public/index.js';
import { PHOTO_BYTES_MAX, PHOTO_FORMATS } from './listing-rules.js';
import type { ConfirmPhotoUploadDto, PhotoUploadDto, PhotoUploadTicketDto, PhotoUploadsAvailabilityDto } from './photo-uploads.dto.js';

/** Uploads a shop may ask in an hour: one seller cannot fill the account (story 04-03). */
export const UPLOADS_PER_HOUR = 60;
const HOUR_MS = 60 * 60 * 1000;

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
   * A pending upload of the caller's approved shop and its signed parameters, at most
   * `UPLOADS_PER_HOUR` an hour per shop (counted under a per-shop lock, so parallel asks
   * cannot pass it together).
   */
  create(user: SessionUser, now = new Date()): Promise<PhotoUploadTicketDto> {
    if (!this.host.available) throw imagesNotConfigured();
    return this.prisma.$transaction(async (tx) => {
      const shop = await ownApprovedShop(tx, user.id);
      await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext('photo-uploads:' || ${shop.id}))`);
      const recent = await tx.photoUpload.count({ where: { storeId: shop.id, createdAt: { gt: new Date(now.getTime() - HOUR_MS) } } });
      if (recent >= UPLOADS_PER_HOUR)
        throw new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'TOO_MANY_UPLOADS', 'Trop de photos envoyées en une heure : réessayez plus tard.');
      const name = randomUUID();
      const upload = await tx.photoUpload.create({ data: { storeId: shop.id, publicId: this.host.publicIdFor(name), createdAt: now } });
      return { id: upload.id, ...this.host.signUpload(name, now.getTime()) };
    });
  }

  /**
   * Marks the caller's upload ready once (1) Cloudinary's answer signature verifies for the
   * public id the API chose, and (2) Cloudinary's report puts it in the listings' folder, as a
   * JPEG, PNG, WebP or HEIC of 10 MB at most. A refused asset is destroyed (the row with it; a
   * failed destroy leaves the row pending for the daily cleanup). Confirming a ready upload again
   * answers it unchanged.
   */
  async confirm(user: SessionUser, id: string, dto: ConfirmPhotoUploadDto): Promise<PhotoUploadDto> {
    if (!this.host.available) throw imagesNotConfigured();
    const upload = await this.own(user, id);
    if (!this.host.verify(upload.publicId, dto.version, dto.signature)) throw notVerified();
    if (upload.status === 'READY') {
      if (upload.version !== BigInt(dto.version)) throw notVerified();
      return this.ready(upload);
    }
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
      await this.discardAsset(upload.id, upload.publicId);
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
    // Gone meanwhile (the cleanup, a discard): nothing to answer.
    if (marked.count === 0) throw uploadNotFound();
    return { id: upload.id, url: this.host.url(upload.publicId, report.version), width: report.width, height: report.height };
  }

  /**
   * « Retirer » a photo not yet on a listing: its asset is destroyed, then its row deleted. A
   * Cloudinary failure leaves the row for the daily cleanup (it is never attached: removed from the form).
   */
  async discard(user: SessionUser, id: string): Promise<void> {
    if (!this.host.available) throw imagesNotConfigured();
    const upload = await this.own(user, id);
    if (upload.listingPhoto) throw new ApiError(HttpStatus.CONFLICT, 'PHOTO_ATTACHED', 'Cette photo est déjà sur un livre.');
    await this.discardAsset(upload.id, upload.publicId);
  }

  /** Destroys the asset, then deletes its row if no listing took it meanwhile; a failure keeps the row for the cleanup. */
  private async discardAsset(id: string, publicId: string): Promise<void> {
    try {
      await this.host.destroy(publicId);
    } catch (error) {
      if (!(error instanceof ImageHostUnavailable)) throw error;
      this.logger.warn('Photo upload not destroyed: left for the daily cleanup');
      return;
    }
    await this.prisma.photoUpload.deleteMany({ where: { id, listingPhoto: null } });
  }

  /** The caller's approved shop's upload `id`, or 404 (another shop's upload is not revealed). */
  private async own(user: SessionUser, id: string) {
    const shop = await this.prisma.$transaction((tx) => ownApprovedShop(tx, user.id));
    const upload = await this.prisma.photoUpload.findFirst({
      where: { id, storeId: shop.id },
      include: { listingPhoto: { select: { id: true } } },
    });
    if (!upload) throw uploadNotFound();
    return upload;
  }

  private ready(upload: { id: string; publicId: string; version: bigint | null; width: number | null; height: number | null }): PhotoUploadDto {
    return { id: upload.id, url: this.host.url(upload.publicId, Number(upload.version)), width: upload.width ?? 0, height: upload.height ?? 0 };
  }
}
