import { Inject, Injectable, Logger } from '@nestjs/common';
import { ImageHostUnavailable } from '../../common/images/cloudinary-client.js';
import { ImageHost } from '../../common/images/image-host.js';
import type { OpenLibraryBudget } from '../../common/open-library/open-library-budget.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { COVER_MIN_BYTES, COVER_MIN_HEIGHT, COVER_MIN_WIDTH, CoverSource, type FoundCover } from './cover-source.js';

/** One attempt at the source (story 15-08: Open Library answers in 30 to 40 s from Yaoundé). */
export const COVER_FETCH_DEADLINE_MS = 60_000;
/** After a failed attempt, the one retry comes this much later; a second failure is FAILED. */
export const COVER_RETRY_DELAY_MS = 2 * 60_000;
/** Attempts before FAILED. */
export const COVER_FETCH_ATTEMPTS = 2;
/** A claim older than this is a worker that stopped (a restart): the row is free again. */
export const COVER_CLAIM_TTL_MS = 2 * 60_000;
/** A held image with no published copy of its ISBN is dropped after this long. */
export const COVER_CANDIDATE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** A cover found NONE is looked up again after this long (15-01's rule). */
export const COVER_NONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** The copy to Cloudinary at promotion. */
export const COVER_COPY_DEADLINE_MS = 30_000;
/** Rows one run fetches at most (one minute's sweep; the budget stops it sooner). */
const FETCH_BATCH = 10;
/** Cloudinary's `format` of a cover kept: the three types the source checked. */
const COVER_FORMATS = new Set(['jpg', 'jpeg', 'png', 'webp']);

/** The process's lookups a minute (one budget for the API process, shared with story 15-05). */
export const COVER_BUDGET = Symbol('COVER_BUDGET');

/** What a run of the fetcher did, for the sweep's log and the tests. */
export type FetchRun = { fetched: number; waiting: boolean };

/** A published copy keeps its edition's cover (« Utiliser cette couverture ») for the ISBN `c."isbn"`. */
const PUBLISHED_KEEPER = Prisma.sql`EXISTS (
  SELECT 1 FROM "Listing" l JOIN "BookEdition" e ON e."id" = l."editionId"
  WHERE e."isbn" = c."isbn" AND l."useEditionCover" AND l."status" = 'PUBLISHED'::"ListingStatus")`;

/**
 * The covers fetched in the background (story 15-08), one row per ISBN-13 (`CoverCandidate`):
 * - `queue`: a lookup asks for an ISBN nobody fetched; the fetch runs right after (`kick`, never
 *   awaited by the request) and in the minute's sweep (a restart, another instance).
 * - `fetchDue`: claims the due rows (`FOR UPDATE SKIP LOCKED`, `claimedAt`), so two workers never
 *   fetch one ISBN; each attempt takes one lookup of the process's Open Library budget (spent: the
 *   row waits, no attempt counted) and has 60 s; one retry after 2 min, then FAILED; a 404 or an
 *   image too small is NONE.
 * - A cover found is held here (its bytes, never sent anywhere) until a copy of its ISBN is
 *   published: `promote` copies it once to Cloudinary and writes `EditionCover` (owner, 13/12:
 *   only a published copy writes the catalogue), after the publish commits, never inside it.
 * - `sweep`: the minute's job (fetch, promote, drop what waited 7 days or was taken down).
 * An admin's takedown (`EditionCover` REMOVED) always wins: nothing of that ISBN is fetched or promoted.
 */
@Injectable()
export class CoverCandidates {
  private readonly logger = new Logger(CoverCandidates.name);
  /** The fetches and promotions started outside a request, until they settle (`idle`). */
  private readonly running = new Set<Promise<unknown>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly source: CoverSource,
    private readonly images: ImageHost,
    @Inject(COVER_BUDGET) private readonly budget: OpenLibraryBudget,
  ) {}

  /**
   * Queues `isbn` (a lookup with no usable stored answer): a new row, or the row again from the
   * start (FAILED, NONE past 30 days, a held image dropped). A row already QUEUED, or a FOUND image
   * held, stays as it is.
   */
  async queue(isbn: string, now: Date): Promise<void> {
    await this.prisma.$executeRaw(Prisma.sql`
      INSERT INTO "CoverCandidate" ("isbn", "status", "attempts", "nextAttemptAt", "checkedAt", "updatedAt")
      VALUES (${isbn}, 'QUEUED'::"CoverFetchStatus", 0, ${now}, ${now}, ${now})
      ON CONFLICT ("isbn") DO UPDATE SET
        "status" = 'QUEUED'::"CoverFetchStatus", "attempts" = 0, "nextAttemptAt" = ${now}, "claimedAt" = NULL,
        "sourceId" = NULL, "bytes" = NULL, "type" = NULL, "width" = NULL, "height" = NULL, "fetchedAt" = NULL,
        "bytesDroppedAt" = NULL, "updatedAt" = ${now}
      WHERE "CoverCandidate"."status" IN ('FAILED'::"CoverFetchStatus", 'NONE'::"CoverFetchStatus")
         OR ("CoverCandidate"."status" = 'FOUND'::"CoverFetchStatus" AND "CoverCandidate"."bytes" IS NULL)`);
  }

  /**
   * Fetches `isbn`, just queued, now, outside the caller's request (never awaited by it). Only that
   * ISBN (review round 2 P3): a lookup never waits behind other sellers' fetches; the batch is the sweep's.
   */
  kick(isbn: string): void {
    this.track(this.fetchDue(new Date(), isbn));
  }

  /**
   * After a write committed on the copy `listingId` (a create, an edit, « Publier », a draft
   * published): when the copy is published and keeps its edition's cover, that ISBN's held cover is
   * promoted to the catalogue, outside the request (never inside the publish's transaction).
   */
  afterPublishOf(listingId: string): void {
    this.track(this.promoteFor(listingId));
  }

  private async promoteFor(listingId: string): Promise<void> {
    const copy = await this.prisma.listing.findUnique({ where: { id: listingId }, select: { status: true, useEditionCover: true, edition: { select: { isbn: true } } } });
    if (copy?.status === 'PUBLISHED' && copy.useEditionCover && copy.edition.isbn) await this.promote(copy.edition.isbn, new Date());
  }

  /** Settles every fetch and promotion started by `kick` and `afterPublishOf` (tests, shutdown). */
  async idle(): Promise<void> {
    while (this.running.size > 0) await Promise.allSettled([...this.running]);
  }

  private track(run: Promise<unknown>): void {
    const settled = run.catch((error: unknown) => this.logger.error(`Cover work failed: ${error instanceof Error ? error.message : String(error)}`));
    this.running.add(settled);
    void settled.finally(() => this.running.delete(settled));
  }

  /**
   * Claims the due QUEUED rows and fetches them one after the other. Each row is claimed again just
   * before its own attempt (review round 1 P1): a batch of 10 attempts of up to 60 s outlives the
   * 2 min claim, so a row whose batch claim expired was taken by another run (the sweep, a kick)
   * and is skipped here; a row still held gets a fresh claim, which outlives its one attempt. The
   * budget spent: the claims are released, no attempt counted, and the run stops (the next sweep
   * goes on). `now` is the run's clock (tests move it): a later claim is `now` plus the time spent.
   * `only`: that ISBN alone (`kick`).
   */
  async fetchDue(now: Date, only?: string): Promise<FetchRun> {
    const started = Date.now();
    const clock = () => new Date(now.getTime() + (Date.now() - started));
    // RETURNING gives the rows in the table's physical order, never the subquery's: the batch is
    // walked in its due order by the outer SELECT (the four CI failures of PR #144).
    const claimed = await this.prisma.$queryRaw<Array<{ isbn: string }>>(Prisma.sql`
      WITH claimed AS (
        UPDATE "CoverCandidate" SET "claimedAt" = ${now}
        WHERE "isbn" IN (
          SELECT "isbn" FROM "CoverCandidate"
          WHERE "status" = 'QUEUED'::"CoverFetchStatus" AND "nextAttemptAt" <= ${now}${only ? Prisma.sql` AND "isbn" = ${only}` : Prisma.empty}
            AND ("claimedAt" IS NULL OR "claimedAt" < ${new Date(now.getTime() - COVER_CLAIM_TTL_MS)})
          ORDER BY "nextAttemptAt"
          LIMIT ${FETCH_BATCH}
          FOR UPDATE SKIP LOCKED)
        RETURNING "isbn", "nextAttemptAt")
      SELECT "isbn" FROM claimed ORDER BY "nextAttemptAt", "isbn"`);
    let fetched = 0;
    for (const [index, { isbn }] of claimed.entries()) {
      const fresh = await this.claimAgain(isbn, now, clock());
      if (!fresh) continue;
      const outcome = await this.fetchOne(isbn, fresh);
      if (outcome === 'waiting') {
        await this.release([isbn], fresh);
        await this.release(claimed.slice(index + 1).map((row) => row.isbn), now);
        return { fetched, waiting: true };
      }
      if (outcome === 'fetched') fetched++;
    }
    return { fetched, waiting: false };
  }

  /** Renews this run's claim `claim` on `isbn` (still QUEUED) as `fresh`; null when another run took it meanwhile. */
  private async claimAgain(isbn: string, claim: Date, fresh: Date): Promise<Date | null> {
    const renewed = await this.prisma.$executeRaw(Prisma.sql`
      UPDATE "CoverCandidate" SET "claimedAt" = ${fresh}
      WHERE "isbn" = ${isbn} AND "status" = 'QUEUED'::"CoverFetchStatus" AND "claimedAt" = ${claim}`);
    return renewed === 1 ? fresh : null;
  }

  /** One attempt at `isbn`, claimed at `claim`. */
  private async fetchOne(isbn: string, claim: Date): Promise<'fetched' | 'skipped' | 'waiting'> {
    const kept = await this.prisma.editionCover.findUnique({ where: { isbn }, select: { status: true } });
    // In the catalogue already, or taken down: nothing to fetch.
    if (kept?.status === 'FOUND' || kept?.status === 'REMOVED') {
      await this.prisma.coverCandidate.deleteMany({ where: { isbn, claimedAt: claim } });
      return 'skipped';
    }
    if (!this.source.configured) {
      await this.release([isbn], claim);
      return 'skipped';
    }
    if (!this.budget.take(Date.now())) return 'waiting';
    let found: FoundCover | null;
    const begun = Date.now();
    try {
      found = await this.source.find(isbn, AbortSignal.timeout(COVER_FETCH_DEADLINE_MS));
    } catch (error) {
      this.logger.warn(`Cover fetch failed for ${isbn}: ${error instanceof Error ? error.message : String(error)}`);
      await this.failed(isbn, claim, Date.now() - begun);
      return 'fetched';
    }
    const done = new Date();
    if (!found) {
      await this.settle(isbn, claim, Prisma.sql`"status" = 'NONE'::"CoverFetchStatus", "attempts" = LEAST("attempts" + 1, ${COVER_FETCH_ATTEMPTS}), "checkedAt" = ${done}`, done);
      return 'fetched';
    }
    const held = await this.settle(
      isbn,
      claim,
      Prisma.sql`"status" = 'FOUND'::"CoverFetchStatus", "attempts" = LEAST("attempts" + 1, ${COVER_FETCH_ATTEMPTS}), "sourceId" = ${found.sourceId},
        "bytes" = ${found.bytes}, "type" = ${found.type}, "width" = ${found.width}::int, "height" = ${found.height}::int,
        "fetchedAt" = ${done}, "checkedAt" = ${done}`,
      done,
    );
    // A copy already published with the box kept (criterion 7): the cover goes to the catalogue now.
    if (held && (await this.hasPublishedKeeper(isbn))) await this.promote(isbn, done);
    return 'fetched';
  }

  /**
   * A failed attempt, which took `spent` ms: retried once 2 min after the failure (review round 1
   * P3: not after the claim, which a 60 s attempt would bring down to 1 min), then FAILED (the next
   * lookup queues it again). On the run's clock: the claim plus the time the attempt took.
   */
  private async failed(isbn: string, claim: Date, spent: number): Promise<void> {
    const done = new Date();
    await this.settle(
      isbn,
      claim,
      Prisma.sql`"attempts" = LEAST("attempts" + 1, ${COVER_FETCH_ATTEMPTS}),
        "status" = CASE WHEN "attempts" + 1 >= ${COVER_FETCH_ATTEMPTS} THEN 'FAILED'::"CoverFetchStatus" ELSE 'QUEUED'::"CoverFetchStatus" END,
        "nextAttemptAt" = ${new Date(claim.getTime() + spent + COVER_RETRY_DELAY_MS)}, "checkedAt" = ${done}`,
      done,
    );
  }

  /** Writes an attempt's outcome on the row this worker still holds (QUEUED, its claim); answers whether it did. */
  private async settle(isbn: string, claim: Date, set: Prisma.Sql, now: Date): Promise<boolean> {
    const written = await this.prisma.$executeRaw(Prisma.sql`
      UPDATE "CoverCandidate" SET ${set}, "claimedAt" = NULL, "updatedAt" = ${now}
      WHERE "isbn" = ${isbn} AND "status" = 'QUEUED'::"CoverFetchStatus" AND "claimedAt" = ${claim}`);
    return written === 1;
  }

  private async release(isbns: string[], claim: Date): Promise<void> {
    if (isbns.length) await this.prisma.coverCandidate.updateMany({ where: { isbn: { in: isbns }, claimedAt: claim }, data: { claimedAt: null } });
  }

  private async hasPublishedKeeper(isbn: string): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<Array<{ kept: boolean }>>(Prisma.sql`
      SELECT ${PUBLISHED_KEEPER} AS "kept" FROM (SELECT ${isbn}::text AS "isbn") c`);
    return rows[0]?.kept === true;
  }

  /**
   * Copies `isbn`'s held cover to the catalogue: claimed (one promotion at a time), uploaded once to
   * Cloudinary (`<folder>/covers/<isbn13>`), checked on Cloudinary's own report as 15-01 does,
   * written to `EditionCover` FOUND (never over REMOVED: the copy is destroyed then), and its bytes
   * dropped. Cloudinary unavailable: the claim is released and the sweep tries again. Answers
   * whether the cover is now in the catalogue.
   */
  async promote(isbn: string, now: Date): Promise<boolean> {
    const [held] = await this.prisma.$queryRaw<Array<{ bytes: Uint8Array; type: string; sourceId: string; claimedAt: Date }>>(Prisma.sql`
      UPDATE "CoverCandidate" SET "claimedAt" = ${now}
      WHERE "isbn" = ${isbn} AND "status" = 'FOUND'::"CoverFetchStatus" AND "bytes" IS NOT NULL
        AND ("claimedAt" IS NULL OR "claimedAt" < ${new Date(now.getTime() - COVER_CLAIM_TTL_MS)})
      RETURNING "bytes", "type", "sourceId", "claimedAt"`);
    if (!held) return false;
    const claim = held.claimedAt;
    const kept = await this.prisma.editionCover.findUnique({ where: { isbn }, select: { status: true } });
    if (kept?.status === 'REMOVED') {
      await this.prisma.coverCandidate.deleteMany({ where: { isbn, claimedAt: claim } });
      return false;
    }
    if (kept?.status === 'FOUND') {
      await this.dropBytes(isbn, claim);
      return true;
    }
    if (!this.images.available) {
      await this.release([isbn], claim);
      return false;
    }
    let report;
    try {
      report = await this.images.copyCover(Buffer.from(held.bytes), held.type as FoundCover['type'], isbn, COVER_COPY_DEADLINE_MS);
    } catch (error) {
      if (!(error instanceof ImageHostUnavailable)) throw error;
      // Refused for good (review round 1 P3: a 4xx on the image itself): never sent again, NONE.
      if (refusedForGood(error)) {
        this.logger.warn(`Cover of ${isbn} refused by Cloudinary (HTTP ${error.status}): NONE`);
        await this.none(isbn, claim);
        return false;
      }
      this.logger.warn(`Cover of ${isbn} not copied to Cloudinary: the sweep tries again`);
      await this.release([isbn], claim);
      return false;
    }
    const fits = COVER_FORMATS.has(report.format) && report.bytes >= COVER_MIN_BYTES && report.width >= COVER_MIN_WIDTH && report.height >= COVER_MIN_HEIGHT;
    if (!fits) {
      await this.destroy(report.publicId);
      await this.none(isbn, claim);
      return false;
    }
    const url = this.images.url(report.publicId, report.version);
    const written = await this.prisma.$executeRaw(Prisma.sql`
      INSERT INTO "EditionCover" ("isbn", "status", "source", "sourceId", "url", "publicId", "width", "height", "checkedAt", "updatedAt")
      VALUES (${isbn}, 'FOUND'::"CoverStatus", 'OPEN_LIBRARY'::"CoverSource", ${held.sourceId}, ${url}, ${report.publicId},
              ${report.width}::int, ${report.height}::int, ${now}, ${now})
      ON CONFLICT ("isbn") DO UPDATE SET
        "status" = EXCLUDED."status", "source" = EXCLUDED."source", "sourceId" = EXCLUDED."sourceId", "url" = EXCLUDED."url",
        "publicId" = EXCLUDED."publicId", "width" = EXCLUDED."width", "height" = EXCLUDED."height",
        "checkedAt" = EXCLUDED."checkedAt", "updatedAt" = EXCLUDED."updatedAt"
      WHERE "EditionCover"."status" <> 'REMOVED'::"CoverStatus"`);
    // An admin removed it meanwhile: the takedown wins, the copy goes.
    if (written !== 1) {
      await this.destroy(report.publicId);
      await this.prisma.coverCandidate.deleteMany({ where: { isbn, claimedAt: claim } });
      return false;
    }
    await this.dropBytes(isbn, claim);
    return true;
  }

  /**
   * The held cover is no cover after all (Cloudinary finds it too small, or refuses it for good):
   * NONE, its bytes dropped. A copy published with only this cover kept (no photo) then shows the
   * generated cover, as any copy with no picture (review round 1 P3, Decisions); its photos, if
   * any, stay.
   */
  private async none(isbn: string, claim: Date): Promise<void> {
    await this.prisma.coverCandidate.updateMany({
      where: { isbn, claimedAt: claim },
      data: { status: 'NONE', bytes: null, type: null, width: null, height: null, sourceId: null, fetchedAt: null, claimedAt: null, checkedAt: new Date() },
    });
  }

  private async dropBytes(isbn: string, claim: Date): Promise<void> {
    await this.prisma.coverCandidate.updateMany({ where: { isbn, claimedAt: claim }, data: { bytes: null, bytesDroppedAt: new Date(), claimedAt: null } });
  }

  /**
   * The minute's sweep: stale claims released (a worker that stopped), a dropped image a published
   * copy still keeps queued again, the due fetches, the held
   * covers of ISBNs with a published copy keeping the box promoted (a Cloudinary failure, a cover
   * fetched after the publish), the images held 7 days with no such copy dropped, the rows of
   * covers taken down deleted.
   */
  async sweep(now: Date): Promise<{ fetched: number; promoted: number; dropped: number }> {
    // The run's clock (review round 2 P3): the fetches may take minutes, so each promotion claim and
    // the 7-day drop read the time spent since `now`, never `now` itself.
    const started = Date.now();
    const clock = () => new Date(now.getTime() + (Date.now() - started));
    await this.prisma.coverCandidate.updateMany({ where: { claimedAt: { lt: new Date(now.getTime() - COVER_CLAIM_TTL_MS) } }, data: { claimedAt: null } });
    // A held image dropped at 7 days while a copy keeping it was being published (the drop read
    // no published keeper before that publish committed: review round 1 P3): fetched again.
    await this.prisma.$executeRaw(Prisma.sql`
      UPDATE "CoverCandidate" c SET
        "status" = 'QUEUED'::"CoverFetchStatus", "attempts" = 0, "nextAttemptAt" = ${now}, "claimedAt" = NULL,
        "sourceId" = NULL, "type" = NULL, "width" = NULL, "height" = NULL, "fetchedAt" = NULL,
        "bytesDroppedAt" = NULL, "updatedAt" = ${now}
      WHERE c."status" = 'FOUND'::"CoverFetchStatus" AND c."bytes" IS NULL AND ${PUBLISHED_KEEPER}
        AND NOT EXISTS (SELECT 1 FROM "EditionCover" k WHERE k."isbn" = c."isbn" AND k."status" IN ('FOUND'::"CoverStatus", 'REMOVED'::"CoverStatus"))`);
    const { fetched } = await this.fetchDue(now);
    const promotable = await this.prisma.$queryRaw<Array<{ isbn: string }>>(Prisma.sql`
      SELECT c."isbn" FROM "CoverCandidate" c
      WHERE c."status" = 'FOUND'::"CoverFetchStatus" AND c."bytes" IS NOT NULL AND ${PUBLISHED_KEEPER}
      ORDER BY c."fetchedAt" LIMIT ${FETCH_BATCH}`);
    let promoted = 0;
    for (const { isbn } of promotable) if (await this.promote(isbn, clock())) promoted++;
    await this.prisma.$executeRaw(Prisma.sql`
      DELETE FROM "CoverCandidate" c
      WHERE EXISTS (SELECT 1 FROM "EditionCover" k WHERE k."isbn" = c."isbn" AND k."status" = 'REMOVED'::"CoverStatus")`);
    const at = clock();
    const dropped = await this.prisma.$executeRaw(Prisma.sql`
      UPDATE "CoverCandidate" c SET "bytes" = NULL, "bytesDroppedAt" = ${at}, "updatedAt" = ${at}
      WHERE c."status" = 'FOUND'::"CoverFetchStatus" AND c."bytes" IS NOT NULL
        AND c."fetchedAt" < ${new Date(at.getTime() - COVER_CANDIDATE_TTL_MS)} AND NOT ${PUBLISHED_KEEPER}
        AND (c."claimedAt" IS NULL OR c."claimedAt" < ${new Date(at.getTime() - COVER_CLAIM_TTL_MS)})`);
    return { fetched, promoted, dropped };
  }

  /** Destroys a cover's Cloudinary copy, best effort. */
  private async destroy(publicId: string): Promise<void> {
    try {
      await this.images.destroy(publicId);
    } catch (error) {
      if (!(error instanceof ImageHostUnavailable)) throw error;
      this.logger.warn(`Edition cover not destroyed at Cloudinary: destroy ${publicId} by hand if it matters`);
    }
  }
}

/**
 * Cloudinary refused the image itself (a 4xx other than credentials, a timeout or the rate limit):
 * sending the same bytes again gets the same answer, so the copy is never tried again.
 */
export function refusedForGood(error: ImageHostUnavailable): boolean {
  const status = error.status;
  return status !== undefined && status >= 400 && status < 500 && ![401, 403, 408, 429].includes(status);
}
