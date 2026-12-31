import { HttpStatus, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { AuditService } from '../../audit/public/index.js';
import { ApiError } from '../../common/errors/api-error.js';
import { ImageHostUnavailable } from '../../common/images/cloudinary-client.js';
import { ImageHost } from '../../common/images/image-host.js';
import { type CoverCount, pictureCount } from '../listing-photos.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { type Allowance, isbn13Of } from '../../catalog/public/index.js';
import { COVER_NONE_TTL_MS, CoverCandidates } from './cover-candidates.service.js';
import { CoverSource } from './cover-source.js';

/** The route that serves a held cover's bytes to the studio (story 15-08). */
export const COVER_PREVIEW_PATH = '/v1/seller/editions/cover/preview';

/**
 * What the seller's form is told (story 15-01, 15-08): the catalogue's cover (`url`), a cover
 * fetched and held until a copy is published (`previewUrl`, our own route), still on its way
 * (PENDING), none, or « unknown, try later ».
 */
export type CoverAnswer =
  | { status: 'FOUND'; url: string; previewUrl: null }
  | { status: 'FOUND'; url: null; previewUrl: string }
  | { status: 'PENDING' }
  | { status: 'NONE' }
  | { status: 'UNKNOWN' };

export { COVER_BUDGET } from './cover-candidates.service.js';

export const isbnInvalid = () => new ApiError(HttpStatus.BAD_REQUEST, 'ISBN_INVALID', 'Cet ISBN n’est pas valide : vérifiez les 13 chiffres.', [{ field: 'isbn', rules: ['isbn13'] }]);
const editionNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'EDITION_NOT_FOUND', 'Ce livre est introuvable dans le catalogue.');
const previewNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'COVER_NOT_FOUND', 'Aucune couverture en attente pour cet ISBN.');
const takedownUnavailable = () =>
  new ApiError(HttpStatus.SERVICE_UNAVAILABLE, 'SERVICE_UNAVAILABLE', 'La couverture n’a pas pu être supprimée chez notre hébergeur d’images : réessayez dans un instant.');

/**
 * The editions' covers (story 15-01), keyed by ISBN-13 (`EditionCover`, the catalogue): a lookup
 * never calls the source inside the request (story 15-08). It answers from what is stored, and
 * queues a background fetch (`CoverCandidates`) for an ISBN nobody fetched. A cover fetched waits as
 * a candidate; it enters the catalogue (Cloudinary, `EditionCover`) only when a copy is published.
 * REMOVED (an admin's takedown) is never fetched again. The route never answers the source's URL.
 */
@Injectable()
export class EditionCovers implements OnModuleInit {
  private readonly logger = new Logger(EditionCovers.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly source: CoverSource,
    private readonly images: ImageHost,
    private readonly audit: AuditService,
    private readonly candidates: CoverCandidates,
  ) {}

  onModuleInit(): void {
    if (!this.source.configured) this.logger.warn('OPEN_LIBRARY_CONTACT is not set: no book cover is looked up');
  }

  /**
   * The cover of the edition typed as `typed` (`GET /v1/seller/editions/cover`): only an ISBN-13
   * with a valid check digit (an ISBN-10, a wrong digit: 400 `ISBN_INVALID`, nothing queued).
   * Answers at once from what is stored: the catalogue's cover, a held candidate (`previewUrl`), a
   * fetch on its way (PENDING), none (checked fewer than 30 days ago, or taken down), or UNKNOWN
   * (the fetch failed twice: this lookup queues it again; no contact set: nothing queued). Anything
   * else is queued, fetched right after (never awaited here) and PENDING. `allowance`: the asking
   * account's share of Open Library (story 15-07 review round 2, P2): queuing a fetch spends one;
   * spent, the answer is UNKNOWN and nothing is queued. `queue: false` (the studio's polling,
   * `GET /v1/seller/editions/cover/state`): the same answer, but nothing is ever queued (what would
   * be is UNKNOWN).
   */
  async cover(typed: string, now = new Date(), allowance?: Allowance, { queue = true }: { queue?: boolean } = {}): Promise<CoverAnswer> {
    const isbn = isbn13OnlyOf(typed);
    if (!isbn) throw isbnInvalid();
    const kept = await this.prisma.editionCover.findUnique({ where: { isbn }, select: { status: true, url: true, checkedAt: true } });
    if (kept?.status === 'FOUND') return { status: 'FOUND', url: kept.url!, previewUrl: null };
    if (kept?.status === 'REMOVED') return { status: 'NONE' };
    // A NONE written by 15-01 at lookup time keeps its 30 days.
    if (kept?.status === 'NONE' && now.getTime() - kept.checkedAt.getTime() < COVER_NONE_TTL_MS) return { status: 'NONE' };
    const held = await this.prisma.coverCandidate.findUnique({ where: { isbn }, select: { status: true, checkedAt: true, bytesDroppedAt: true } });
    if (held?.status === 'FOUND' && held.bytesDroppedAt === null) return { status: 'FOUND', url: null, previewUrl: previewUrlOf(isbn) };
    // Queued but no contact set (removed since): never fetched until it is, so not known now
    // rather than PENDING for ever (review round 2 P3).
    if (held?.status === 'QUEUED') return this.source.configured ? { status: 'PENDING' } : { status: 'UNKNOWN' };
    if (held?.status === 'NONE' && now.getTime() - held.checkedAt.getTime() < COVER_NONE_TTL_MS) return { status: 'NONE' };
    // Not configured: nothing queued (a contact set later fetches it).
    if (!this.source.configured || !queue) return { status: 'UNKNOWN' };
    if (allowance && !allowance.take(now.getTime())) return { status: 'UNKNOWN' };
    await this.candidates.queue(isbn, now);
    this.candidates.kick(isbn);
    // Failed twice: said once, and queued again for the next lookup (« Réessayer »).
    return held?.status === 'FAILED' ? { status: 'UNKNOWN' } : { status: 'PENDING' };
  }

  /** The kept covers of `isbns` (story 15-09's suggestions), by ISBN: one read, never a lookup. */
  foundUrls(isbns: readonly string[]): Promise<Map<string, string>> {
    return foundCoverUrls(this.prisma, isbns);
  }

  /**
   * The held cover's image (`GET /v1/seller/editions/cover/preview`): its bytes and type, for the
   * studio only, with its MIME type (`image/jpeg`…). An ISBN with no held image (or one taken down): 404.
   */
  async preview(typed: string): Promise<{ bytes: Buffer; type: string }> {
    const isbn = isbn13OnlyOf(typed);
    if (!isbn) throw isbnInvalid();
    const kept = await this.prisma.editionCover.findUnique({ where: { isbn }, select: { status: true } });
    if (kept?.status === 'REMOVED') throw previewNotFound();
    const held = await this.prisma.coverCandidate.findUnique({ where: { isbn }, select: { status: true, bytes: true, type: true } });
    if (held?.status !== 'FOUND' || !held.bytes || !held.type) throw previewNotFound();
    return { bytes: Buffer.from(held.bytes), type: `image/${held.type}` };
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

/** The cover kept at Cloudinary (FOUND) of each of `isbns` that has one (story 15-09's suggestions): one read. */
export async function foundCoverUrls(db: Pick<Prisma.TransactionClient, 'editionCover'>, isbns: readonly string[]): Promise<Map<string, string>> {
  if (isbns.length === 0) return new Map();
  const kept = await db.editionCover.findMany({ where: { isbn: { in: [...isbns] }, status: 'FOUND', url: { not: null } }, select: { isbn: true, url: true } });
  return new Map(kept.map((row) => [row.isbn, row.url!]));
}

/** The 13 digits of `typed` when it is an ISBN-13 with a valid check digit (separators allowed); an ISBN-10 is not one. */
export function isbn13OnlyOf(typed: string): string | null {
  const digits = typed.replace(/[\s-]/g, '');
  return /^\d{13}$/.test(digits) && isbn13Of(digits) === digits ? digits : null;
}

/**
 * Where the cover of `isbn` stands for a copy that keeps the box (story 15-08, `checkPictures`):
 * FOUND when the catalogue has it or a fetched candidate is held; KEPT otherwise (queued, failed,
 * none, taken down, never asked): it counts toward the 6 whatever its state (criterion 8), never
 * toward the 1. No ISBN: NONE. Read inside the caller's transaction.
 */
export async function coverCountOfIsbn(tx: Prisma.TransactionClient, isbn: string | null): Promise<CoverCount> {
  if (!isbn) return 'NONE';
  const kept = await tx.editionCover.findUnique({ where: { isbn }, select: { status: true } });
  if (kept?.status === 'FOUND') return 'FOUND';
  if (kept?.status === 'REMOVED') return 'KEPT';
  const held = await tx.coverCandidate.findUnique({ where: { isbn }, select: { status: true, bytesDroppedAt: true } });
  return held?.status === 'FOUND' && held.bytesDroppedAt === null ? 'FOUND' : 'KEPT';
}

/** `coverCountOfIsbn` of the edition `editionId`'s ISBN, for a copy that keeps the cover (`kept`); not kept: NONE. */
export async function coverCount(tx: Prisma.TransactionClient, editionId: string, kept: boolean): Promise<CoverCount> {
  if (!kept) return 'NONE';
  const edition = await tx.bookEdition.findUnique({ where: { id: editionId }, select: { isbn: true } });
  return coverCountOfIsbn(tx, edition?.isbn ?? null);
}

/** The pictures the copy counts now (story 15-08), `before` a change to it: its photos, its kept cover. */
export async function copyPictures(tx: Prisma.TransactionClient, copy: { editionId: string; useEditionCover: boolean; photos: readonly unknown[] }): Promise<number> {
  return pictureCount(copy.photos.length, await coverCount(tx, copy.editionId, copy.useEditionCover));
}

/** The held cover's preview path for `isbn` (under the API's root, as the web client calls it through `/api`). */
export function previewUrlOf(isbn: string): string {
  return `${COVER_PREVIEW_PATH}?isbn=${isbn}`;
}
