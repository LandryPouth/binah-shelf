import { HttpStatus, Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { AuditService } from '../../audit/public/index.js';
import { ApiError } from '../../common/errors/api-error.js';
import { ImageHostUnavailable } from '../../common/images/cloudinary-client.js';
import { ImageHost } from '../../common/images/image-host.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { isbn13Of } from '../isbn.js';
import { CoverBudget } from './cover-budget.js';
import { COVER_MIN_BYTES, COVER_MIN_HEIGHT, COVER_MIN_WIDTH, CoverSource, CoverSourceUnavailable, type FoundCover } from './cover-source.js';

/** A cover found NONE is looked up again after this long; FOUND and REMOVED never are. */
export const COVER_RETRY_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
/** Cloudinary's `format` of a cover kept: the three types the source checked. */
const COVER_FORMATS = new Set(['jpg', 'jpeg', 'png', 'webp']);

/** What the seller's form is told (story 15-01): the edition's cover, none, or « unknown, try later ». */
export type CoverAnswer = { status: 'FOUND'; url: string } | { status: 'NONE' } | { status: 'UNKNOWN' };

/** The process's lookups a minute (one budget for the API process, shared with story 15-05 later). */
export const COVER_BUDGET = Symbol('COVER_BUDGET');

export const isbnInvalid = () => new ApiError(HttpStatus.BAD_REQUEST, 'ISBN_INVALID', 'Cet ISBN n’est pas valide : vérifiez les 13 chiffres.', [{ field: 'isbn', rules: ['isbn13'] }]);
const editionNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'EDITION_NOT_FOUND', 'Ce livre est introuvable dans le catalogue.');

/**
 * The editions' covers (story 15-01), keyed by ISBN-13 (`EditionCover`): looked up at the source
 * (`CoverSource`, Open Library) within the process's budget, copied once to Cloudinary, kept.
 * FOUND is never looked up again, NONE after 30 days, REMOVED (an admin's takedown) never.
 * The route never answers the source's URL, only Cloudinary's.
 */
@Injectable()
export class EditionCovers implements OnModuleInit {
  private readonly logger = new Logger(EditionCovers.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly source: CoverSource,
    private readonly images: ImageHost,
    private readonly audit: AuditService,
    @Inject(COVER_BUDGET) private readonly budget: CoverBudget,
  ) {}

  onModuleInit(): void {
    if (!this.source.configured) this.logger.warn('OPEN_LIBRARY_CONTACT is not set: no book cover is looked up');
  }

  /**
   * The cover of the edition typed as `typed` (`GET /v1/seller/editions/cover`): only an ISBN-13
   * with a valid check digit (an ISBN-10, a wrong digit: 400 `ISBN_INVALID`, nothing sent). The
   * stored answer when there is one; else one lookup within the budget, copied to Cloudinary.
   */
  async cover(typed: string, now = new Date()): Promise<CoverAnswer> {
    const isbn = isbn13OnlyOf(typed);
    if (!isbn) throw isbnInvalid();
    const kept = await this.prisma.editionCover.findUnique({ where: { isbn }, select: { status: true, url: true, checkedAt: true } });
    if (kept?.status === 'FOUND') return { status: 'FOUND', url: kept.url! };
    if (kept?.status === 'REMOVED') return { status: 'NONE' };
    if (kept?.status === 'NONE' && now.getTime() - kept.checkedAt.getTime() < COVER_RETRY_AFTER_MS) return { status: 'NONE' };
    // Not configured: nothing sent, nothing kept (a contact set later looks it up).
    if (!this.source.configured) return { status: 'NONE' };
    // Without Cloudinary no cover can be kept: unknown, nothing sent.
    if (!this.images.available || !this.budget.take(now.getTime())) return { status: 'UNKNOWN' };
    let found: FoundCover | null;
    try {
      found = await this.source.find(isbn);
    } catch (error) {
      if (error instanceof CoverSourceUnavailable) return { status: 'UNKNOWN' };
      throw error;
    }
    if (!found) {
      await this.keep(isbn, { status: 'NONE' }, now);
      return { status: 'NONE' };
    }
    return this.copy(isbn, found, now);
  }

  /** The cover found, copied once to Cloudinary, checked again on Cloudinary's own report, kept. */
  private async copy(isbn: string, found: FoundCover, now: Date): Promise<CoverAnswer> {
    let report;
    try {
      report = await this.images.copyCover(found.imageUrl, isbn);
    } catch (error) {
      if (error instanceof ImageHostUnavailable) return { status: 'UNKNOWN' };
      throw error;
    }
    const fits = COVER_FORMATS.has(report.format) && report.bytes >= COVER_MIN_BYTES && report.width >= COVER_MIN_WIDTH && report.height >= COVER_MIN_HEIGHT;
    if (!fits) {
      await this.destroy(report.publicId);
      await this.keep(isbn, { status: 'NONE' }, now);
      return { status: 'NONE' };
    }
    const url = this.images.url(report.publicId, report.version);
    const kept = await this.keep(
      isbn,
      { status: 'FOUND', source: 'OPEN_LIBRARY', sourceId: found.sourceId, url, publicId: report.publicId, width: report.width, height: report.height },
      now,
    );
    // An admin removed it meanwhile: the takedown wins, the copy goes.
    if (!kept) {
      await this.destroy(report.publicId);
      return { status: 'NONE' };
    }
    return { status: 'FOUND', url };
  }

  /**
   * Writes the lookup's answer for `isbn`, unless an admin removed it (REMOVED stays: never looked
   * up again). Answers whether it was written.
   */
  private async keep(
    isbn: string,
    cover: { status: 'NONE' } | { status: 'FOUND'; source: 'OPEN_LIBRARY'; sourceId: string; url: string; publicId: string; width: number; height: number },
    now: Date,
  ): Promise<boolean> {
    const found = cover.status === 'FOUND' ? cover : null;
    const written = await this.prisma.$executeRaw(Prisma.sql`
      INSERT INTO "EditionCover" ("isbn", "status", "source", "sourceId", "url", "publicId", "width", "height", "checkedAt", "updatedAt")
      VALUES (${isbn}, ${cover.status}::"CoverStatus", ${found?.source ?? null}::"CoverSource", ${found?.sourceId ?? null}, ${found?.url ?? null},
              ${found?.publicId ?? null}, ${found?.width ?? null}::int, ${found?.height ?? null}::int, ${now}, ${now})
      ON CONFLICT ("isbn") DO UPDATE SET
        "status" = EXCLUDED."status", "source" = EXCLUDED."source", "sourceId" = EXCLUDED."sourceId", "url" = EXCLUDED."url",
        "publicId" = EXCLUDED."publicId", "width" = EXCLUDED."width", "height" = EXCLUDED."height",
        "checkedAt" = EXCLUDED."checkedAt", "updatedAt" = EXCLUDED."updatedAt"
      WHERE "EditionCover"."status" <> 'REMOVED'::"CoverStatus"`);
    return written === 1;
  }

  /**
   * « Retirer cette couverture » (story 15-01, an admin, on a publisher's request): the cover of
   * the edition `editionId` becomes REMOVED (never looked up again), its Cloudinary copy is
   * destroyed, and the journal names the admin. An edition without ISBN, or unknown: 404. Copies
   * published with that cover alone stay published and show the generated cover.
   */
  async remove(editionId: string, actorId: string, now = new Date()): Promise<void> {
    const publicId = await this.prisma.$transaction(async (tx) => {
      const edition = await tx.bookEdition.findUnique({ where: { id: editionId }, select: { isbn: true } });
      if (!edition?.isbn) throw editionNotFound();
      const before = await tx.editionCover.findUnique({ where: { isbn: edition.isbn }, select: { status: true, sourceId: true, publicId: true } });
      await tx.editionCover.upsert({
        where: { isbn: edition.isbn },
        create: { isbn: edition.isbn, status: 'REMOVED', checkedAt: now },
        update: { status: 'REMOVED', source: null, sourceId: null, url: null, publicId: null, width: null, height: null, checkedAt: now },
      });
      await this.audit.record(tx, {
        actorId,
        action: 'EDITION_COVER_REMOVED',
        subjectType: 'BookEdition',
        subjectId: editionId,
        before: { isbn: edition.isbn, status: before?.status ?? null, sourceId: before?.sourceId ?? null },
        after: { status: 'REMOVED' },
      });
      return before?.publicId ?? null;
    });
    if (publicId) await this.destroy(publicId);
  }

  /** Destroys a cover's Cloudinary copy, best effort: a failure is logged, the copy is no longer shown anyway. */
  private async destroy(publicId: string): Promise<void> {
    try {
      await this.images.destroy(publicId);
    } catch (error) {
      if (!(error instanceof ImageHostUnavailable)) throw error;
      this.logger.warn('Edition cover not destroyed at Cloudinary: destroy it by hand if it matters');
    }
  }
}

/** The 13 digits of `typed` when it is an ISBN-13 with a valid check digit (separators allowed); an ISBN-10 is not one. */
export function isbn13OnlyOf(typed: string): string | null {
  const digits = typed.replace(/[\s-]/g, '');
  return /^\d{13}$/.test(digits) && isbn13Of(digits) === digits ? digits : null;
}

/**
 * Whether the copy of `editionId` may show, and count, its edition's cover (story 15-01): its
 * edition has an ISBN whose cover is FOUND. Read inside the caller's transaction.
 */
export async function editionCoverFound(tx: Prisma.TransactionClient, editionId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ found: boolean }>>(Prisma.sql`
    SELECT EXISTS (
      SELECT 1 FROM "BookEdition" e JOIN "EditionCover" c ON c."isbn" = e."isbn" AND c."status" = 'FOUND'::"CoverStatus"
      WHERE e."id" = ${editionId}::uuid
    ) AS "found"`);
  return rows[0]?.found === true;
}
