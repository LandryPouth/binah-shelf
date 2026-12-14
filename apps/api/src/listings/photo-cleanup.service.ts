import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CRON_LOCK, DEFAULT_TIMEOUT_MS, withCronLock } from '../common/cron-lock.js';
import { ImageHostUnavailable } from '../common/images/cloudinary-client.js';
import { ImageHost } from '../common/images/image-host.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UPLOAD_TTL_MS } from './listing-photos.js';

/** The job's name in the scheduler, so a test can see it is registered. */
export const PHOTO_CLEANUP_JOB = 'photo-upload-cleanup';
/** Uploads handled per run; the next run takes the rest. */
const BATCH = 500;
/**
 * The run stops destroying this long before its lock's bound, so it always ends inside it: each
 * Cloudinary call may take up to the client's 10 s timeout, and a degraded Cloudinary would make
 * 500 calls last far longer than the bound. What is left waits for the next run.
 */
const DEADLINE_MARGIN_MS = 60_000;

/**
 * Once a day (story 04-03, decided by the human on 02/12/2026): every upload on no listing more
 * than 24 h old is destroyed on Cloudinary, then its row deleted: pending ones (the seller left
 * mid-upload), ready ones no listing took (the listing is gone), and removed or refused ones
 * (DISCARDED: destroyed once already, destroyed again here because their signed ticket was usable
 * for an hour after, so a late upload is caught). An attached photo is never touched. Idempotent:
 * a Cloudinary failure dates the row (`cleanupFailedAt`) and leaves it for the next run, after the
 * rows never tried, so failing rows never block the others; a row a listing took meanwhile is kept
 * (a listing takes an upload only within 23 h).
 * One instance runs it at a time (story 14-04): its lock is held for the whole run, Cloudinary calls
 * included, under the default 10-minute bound; the run stops destroying a minute before that bound
 * (a degraded Cloudinary answers each call in up to 10 s), and the rest waits for the next run. A
 * second instance skips.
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
    const deadline = Date.now() + DEFAULT_TIMEOUT_MS - DEADLINE_MARGIN_MS;
    await withCronLock(this.prisma, CRON_LOCK.PHOTO_CLEANUP, async () => {
      const { destroyed, kept, deferred, stuck } = await this.purge(new Date(), BATCH, deadline);
      this.logger.log(
        `Photo uploads destroyed: ${destroyed}, left for the next run: ${kept} failed and ${deferred} not tried in time, failing at least once: ${stuck}`,
      );
    });
  }

  /**
   * `stuck`: due rows whose destroy failed at least once and are still there (to watch in the logs).
   * `deferred`: rows of this batch not tried because the run reached its `deadline` (epoch ms); they
   * are left as they are, for the next run.
   */
  async purge(
    now = new Date(),
    batch = BATCH,
    deadline = Number.POSITIVE_INFINITY,
  ): Promise<{ destroyed: number; kept: number; deferred: number; stuck: number }> {
    // On no listing and no request (a closed or hidden request lets its cover go, story 11-04).
    const due = { createdAt: { lt: new Date(now.getTime() - UPLOAD_TTL_MS) }, listingPhoto: null, bookRequest: null };
    const stale = await this.prisma.photoUpload.findMany({
      where: due,
      select: { id: true, publicId: true },
      orderBy: [{ cleanupFailedAt: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }],
      take: batch,
    });
    let destroyed = 0;
    let kept = 0;
    let deferred = 0;
    for (const upload of stale) {
      if (Date.now() >= deadline) {
        deferred += 1;
        continue;
      }
      try {
        await this.host.destroy(upload.publicId);
      } catch (error) {
        if (!(error instanceof ImageHostUnavailable)) throw error;
        await this.prisma.photoUpload.update({ where: { id: upload.id }, data: { cleanupFailedAt: now } });
        kept += 1;
        continue;
      }
      const gone = await this.prisma.photoUpload.deleteMany({ where: { id: upload.id, listingPhoto: null, bookRequest: null } });
      destroyed += gone.count;
    }
    const stuck = await this.prisma.photoUpload.count({ where: { ...due, cleanupFailedAt: { not: null } } });
    return { destroyed, kept, deferred, stuck };
  }
}
