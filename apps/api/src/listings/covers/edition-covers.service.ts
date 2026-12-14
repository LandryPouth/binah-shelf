import { HttpStatus, Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { AuditService } from '../../audit/public/index.js';
import { ApiError } from '../../common/errors/api-error.js';
import { ImageHostUnavailable } from '../../common/images/cloudinary-client.js';
import { ImageHost } from '../../common/images/image-host.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { type Allowance, isbn13Of } from '../../catalog/public/index.js';
import { OpenLibraryBudget } from '../../common/open-library/open-library-budget.js';
import { COVER_MIN_BYTES, COVER_MIN_HEIGHT, COVER_MIN_WIDTH, CoverSource, CoverSourceUnavailable, type FoundCover } from './cover-source.js';

/** A cover found NONE is looked up again after this long; FOUND and REMOVED never are. */
export const COVER_RETRY_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
/** The whole lookup, the source and the copy to Cloudinary together (the spec's 8 s). */
export const COVER_LOOKUP_DEADLINE_MS = 8_000;
/** Cloudinary's `format` of a cover kept: the three types the source checked. */
const COVER_FORMATS = new Set(['jpg', 'jpeg', 'png', 'webp']);

/** What the seller's form is told (story 15-01): the edition's cover, none, or « unknown, try later ». */
export type CoverAnswer = { status: 'FOUND'; url: string } | { status: 'NONE' } | { status: 'UNKNOWN' };

/** The process's lookups a minute (one budget for the API process, shared with story 15-05 later). */
export const COVER_BUDGET = Symbol('COVER_BUDGET');

export const isbnInvalid = () => new ApiError(HttpStatus.BAD_REQUEST, 'ISBN_INVALID', 'Cet ISBN n’est pas valide : vérifiez les 13 chiffres.', [{ field: 'isbn', rules: ['isbn13'] }]);
const editionNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'EDITION_NOT_FOUND', 'Ce livre est introuvable dans le catalogue.');
const takedownUnavailable = () =>
  new ApiError(HttpStatus.SERVICE_UNAVAILABLE, 'SERVICE_UNAVAILABLE', 'La couverture n’a pas pu être supprimée chez notre hébergeur d’images : réessayez dans un instant.');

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
    @Inject(COVER_BUDGET) private readonly budget: OpenLibraryBudget,
  ) {}

  onModuleInit(): void {
    if (!this.source.configured) this.logger.warn('OPEN_LIBRARY_CONTACT is not set: no book cover is looked up');
  }

  /**
   * The cover of the edition typed as `typed` (`GET /v1/seller/editions/cover`): only an ISBN-13
   * with a valid check digit (an ISBN-10, a wrong digit: 400 `ISBN_INVALID`, nothing sent). The
   * stored answer when there is one; else one lookup within the budget, copied to Cloudinary.
   * `allowance`: the asking account's share of Open Library (story 15-07 review round 2, P2), the one
   * the facts lookups spend too, taken before the process's budget.
   */
  async cover(typed: string, now = new Date(), allowance?: Allowance): Promise<CoverAnswer> {
    const isbn = isbn13OnlyOf(typed);
    if (!isbn) throw isbnInvalid();
    const kept = await this.prisma.editionCover.findUnique({ where: { isbn }, select: { status: true, url: true, checkedAt: true } });
    if (kept?.status === 'FOUND') return { status: 'FOUND', url: kept.url! };
    if (kept?.status === 'REMOVED') return { status: 'NONE' };
    if (kept?.status === 'NONE' && now.getTime() - kept.checkedAt.getTime() < COVER_RETRY_AFTER_MS) return { status: 'NONE' };
    // Not configured: nothing sent, nothing kept (a contact set later looks it up).
    if (!this.source.configured) return { status: 'NONE' };
    // Without Cloudinary no cover can be kept: unknown, nothing sent.
    if (!this.images.available || (allowance && !allowance.take(now.getTime())) || !this.budget.take(now.getTime())) return { status: 'UNKNOWN' };
    const started = Date.now();
    let found: FoundCover | null;
    try {
      found = await this.source.find(isbn, AbortSignal.timeout(COVER_LOOKUP_DEADLINE_MS));
    } catch (error) {
      if (error instanceof CoverSourceUnavailable) return { status: 'UNKNOWN' };
      throw error;
    }
    if (!found) {
      await this.keep(isbn, { status: 'NONE' }, now);
      return { status: 'NONE' };
    }
    return this.copy(isbn, found, now, COVER_LOOKUP_DEADLINE_MS - (Date.now() - started));
  }

  /** The cover found, copied once to Cloudinary, checked again on Cloudinary's own report, kept. */
  private async copy(isbn: string, found: FoundCover, now: Date, timeLeftMs: number): Promise<CoverAnswer> {
    if (timeLeftMs <= 0) return { status: 'UNKNOWN' };
    let report;
    try {
      report = await this.images.copyCover(found.bytes, found.type, isbn, timeLeftMs);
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
   * « Retirer cette couverture » (story 15-01, an admin, on a publisher's request): the cover's
   * Cloudinary copy is destroyed first; if Cloudinary cannot, 503 and nothing changes (the admin
   * retries: a takedown is never reported done while the image is still public). Then the cover of
   * the edition `editionId` becomes REMOVED (never looked up again),  the orders that kept its URL
   * show the generated cover (`removedCovers`), and the journal names the admin and the Cloudinary asset. An edition
   * without ISBN, or unknown: 404. Copies published with that cover alone stay published.
   */
  async remove(editionId: string, actorId: string, now = new Date()): Promise<void> {
    const edition = await this.prisma.bookEdition.findUnique({ where: { id: editionId }, select: { isbn: true } });
    if (!edition?.isbn) throw editionNotFound();
    const isbn = edition.isbn;
    const kept = await this.prisma.editionCover.findUnique({ where: { isbn }, select: { publicId: true } });
    if (kept?.publicId) {
      try {
        await this.images.destroy(kept.publicId);
      } catch (error) {
        if (!(error instanceof ImageHostUnavailable)) throw error;
        this.logger.warn(`Edition cover takedown refused: Cloudinary did not destroy ${kept.publicId}`);
        throw takedownUnavailable();
      }
    }
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.editionCover.findUnique({ where: { isbn }, select: { status: true, sourceId: true, url: true, publicId: true } });
      // A copy that landed between the destroy and this lock: destroyed too, after the commit.
      const late = before?.publicId && before.publicId !== kept?.publicId ? before.publicId : null;
      await tx.editionCover.upsert({
        where: { isbn },
        create: { isbn, status: 'REMOVED', checkedAt: now },
        update: { status: 'REMOVED', source: null, sourceId: null, url: null, publicId: null, width: null, height: null, checkedAt: now },
      });
      await this.audit.record(tx, {
        actorId,
        action: 'EDITION_COVER_REMOVED',
        subjectType: 'BookEdition',
        subjectId: editionId,
        before: { isbn, status: before?.status ?? null, sourceId: before?.sourceId ?? null, publicId: before?.publicId ?? kept?.publicId ?? null },
        after: { status: 'REMOVED' },
      });
      return late;
    }).then((late) => (late ? this.destroy(late) : undefined));
  }

  /** Destroys a cover's Cloudinary copy, best effort: a failure is logged with the asset, the copy is no longer shown anyway. */
  private async destroy(publicId: string): Promise<void> {
    try {
      await this.images.destroy(publicId);
    } catch (error) {
      if (!(error instanceof ImageHostUnavailable)) throw error;
      this.logger.warn(`Edition cover not destroyed at Cloudinary: destroy ${publicId} by hand if it matters`);
    }
  }
}

/** A delivery URL of an edition cover kept at Cloudinary: `…/covers/<ISBN-13>`. */
const COVER_PATH = /\/covers\/(97[89]\d{10})(?=$|[/.?])/;

/**
 * Which of `urls` are edition covers no longer kept (story 15-01, review P3): taken down, so
 * destroyed at Cloudinary. An order keeps the picture it was bought with (its snapshot); the
 * order pages read them through this and draw the generated cover instead of a broken image.
 * One read; a URL that is no cover is never in the answer.
 */
export async function removedCovers(db: Prisma.TransactionClient, urls: ReadonlyArray<string | null>): Promise<Set<string>> {
  const covers = [...new Set(urls.filter((url): url is string => url !== null && COVER_PATH.test(url)))];
  if (covers.length === 0) return new Set();
  const isbns = [...new Set(covers.map((url) => COVER_PATH.exec(url)![1]!))];
  const kept = await db.editionCover.findMany({ where: { isbn: { in: isbns }, status: 'FOUND' }, select: { url: true } });
  const live = new Set(kept.map((row) => row.url));
  return new Set(covers.filter((url) => !live.has(url)));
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
