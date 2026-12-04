import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ImageHostUnavailable } from '../common/images/cloudinary-client.js';
import { ImageHost } from '../common/images/image-host.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UPLOAD_TTL_MS } from './listing-photos.js';

/** The job's name in the scheduler, so a test can see it is registered. */
export const PHOTO_CLEANUP_JOB = 'photo-upload-cleanup';
/** Uploads handled per run; the next run takes the rest. */
const BATCH = 500;

/**
 * Once a day (story 04-03, decided by the human on 02/12/2026): uploads pending for more than
 * 24 h (the seller left mid-upload) and ready ones no listing took within 24 h (removed from the
 * form, or the listing is gone) are destroyed on Cloudinary, then their rows deleted. An attached
 * photo is never touched. Idempotent: a Cloudinary failure leaves the row for the next run, and a
 * row a listing took meanwhile is kept (a listing takes an upload only within 23 h).
 */
@Injectable()
export class PhotoCleanup {
  private readonly logger = new Logger(PhotoCleanup.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly host: ImageHost,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_4AM, { name: PHOTO_CLEANUP_JOB })
  async run(): Promise<void> {
    if (!this.host.available) return;
    const { destroyed, kept } = await this.purge();
    this.logger.log(`Photo uploads destroyed: ${destroyed}, left for the next run: ${kept}`);
  }

  async purge(now = new Date()): Promise<{ destroyed: number; kept: number }> {
    const stale = await this.prisma.photoUpload.findMany({
      where: { createdAt: { lt: new Date(now.getTime() - UPLOAD_TTL_MS) }, listingPhoto: null },
      select: { id: true, publicId: true },
      orderBy: { createdAt: 'asc' },
      take: BATCH,
    });
    let destroyed = 0;
    let kept = 0;
    for (const upload of stale) {
      try {
        await this.host.destroy(upload.publicId);
      } catch (error) {
        if (!(error instanceof ImageHostUnavailable)) throw error;
        kept += 1;
        continue;
      }
      const gone = await this.prisma.photoUpload.deleteMany({ where: { id: upload.id, listingPhoto: null } });
      destroyed += gone.count;
    }
    return { destroyed, kept };
  }
}
