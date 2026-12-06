import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { BookCondition, BookFormat, City, Rayon } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { editionOfThePage, offerSummary } from './book-page.js';
import { type BookPageDto, SAME_RAYON_MAX } from './book-page.dto.js';
import type { EditionLabelDto } from './edition-label.dto.js';
import { COPIES_WITH_BOOKS, type CopyRow, HOME_MAX_AGE_S, HOME_STATEMENT_TIMEOUT_MS, toItem } from './home.service.js';
import { type BookOffer, type OfferPhoto, bookOffers, offerPhotos } from './in-stock-copies.js';
import type { SearchItemDto } from './search.dto.js';
import { allowedPhotoUrl, stoppedByTimeout } from './search.service.js';

/** An edition of the work, as the page reads it. */
type Edition = {
  id: string;
  isbn: string | null;
  publisher: string | null;
  publishedYear: number | null;
  format: BookFormat | null;
  pages: number | null;
};

/** The reference block of the page: an edition's columns, or none (every one null). */
function reference(edition: Edition | undefined) {
  return {
    isbn: edition?.isbn ?? null,
    publisher: edition?.publisher ?? null,
    publishedYear: edition?.publishedYear ?? null,
    format: edition?.format ?? null,
    pages: edition?.pages ?? null,
  };
}

/**
 * How the page labels an offer with its edition (story 04-01): `{ edition }` (publisher, format,
 * year) among `editions`, the editions of the offers when they are several (story 04-09). Two editions whose publisher, format and year are the same would read alike:
 * each of them then carries its ISBN too (review 04-01 round 1).
 */
function labeller(editions: Edition[]): (editionId: string) => { edition?: EditionLabelDto } {
  if (editions.length < 2) return () => ({});
  const byId = new Map(editions.map((e) => [e.id, e]));
  const key = (e: Edition) => JSON.stringify([e.publisher, e.format, e.publishedYear]);
  const alike = new Map<string, number>();
  for (const e of editions) alike.set(key(e), (alike.get(key(e)) ?? 0) + 1);
  return (editionId) => {
    const e = byId.get(editionId);
    if (!e) return {};
    const isbn = alike.get(key(e))! > 1 && e.isbn !== null ? { isbn: e.isbn } : {};
    return { edition: { publisher: e.publisher, format: e.format, publishedYear: e.publishedYear, ...isbn } };
  };
}

/** How long a rail that could not be read is left out before the next try (a slow database is not asked again at every page). */
export const RAIL_RETRY_MS = 10_000;

@Injectable()
export class BooksService {
  /** Longest the rail's read may run (the home's limit); overridable by a test. */
  statementTimeoutMs = HOME_STATEMENT_TIMEOUT_MS;
  /** How long a rayon's rail is reused in this process (the home's 60 s); overridable by a test. */
  railMaxAgeMs = HOME_MAX_AGE_S * 1000;

  private rails = new Map<Rayon, { until: number; value: Promise<SearchItemDto[]> }>();
  private readonly logger = new Logger(BooksService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * The book page of `slug` (story 04-09, rule P5 rewritten), or null when the book is unknown or
   * not approved (story 04-04): the work, and every offer in stock of the book read through the
   * catalog's seam (`bookOffers`: public copies of approved shops, cheapest first), each with its
   * photos. The book is the work (story 04-01): its offers are of every edition. The details are
   * the edition of every offer (with none, the work's only edition); offers of several editions
   * leave them empty and carry their own label (`editionOfThePage`).
   */
  async findBookPage(slug: string): Promise<BookPageDto | null> {
    // A work a seller proposed is no reader's until approved (story 04-04): a pending or refused one is unknown here.
    const book = await this.prisma.book.findFirst({
      where: { slug, status: 'APPROVED' },
      select: {
        id: true,
        slug: true,
        title: true,
        author: true,
        rayon: true,
        language: true,
        summary: true,
        editions: {
          // Only approved editions: a pending « autre édition » says nothing on the page (story 04-04).
          where: { status: 'APPROVED' },
          select: { id: true, isbn: true, publisher: true, publishedYear: true, format: true, pages: true },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });
    if (!book) return null;
    const { id: bookId, editions, ...work } = book;
    const [offers, sameRayon] = await Promise.all([this.offers(bookId), book.rayon ? this.sameRayon(book.slug, book.rayon) : []]);
    const photos = await this.photos(offers);
    const { shown, labelled } = editionOfThePage(offers, editions.map((e) => e.id));
    const among = new Set(offers.map((o) => o.editionId));
    const label = labelled ? labeller(editions.filter((e) => among.has(e.id))) : () => ({});
    return {
      ...work,
      ...reference(editions.find((e) => e.id === shown)),
      offers: offers.map((o) => ({
        listingId: o.listingId,
        store: { slug: o.storeSlug, name: o.storeName, district: o.district, city: o.city as City },
        priceXaf: o.priceXaf,
        condition: o.condition as BookCondition,
        quantity: o.quantity,
        photos: photos.get(o.listingId) ?? [],
        description: o.description,
        ...label(o.editionId),
      })),
      ...offerSummary(offers),
      sameRayon,
    };
  }

  /** Every offer of the book, in stock, ordered (`bookOffers`). */
  private offers(bookId: string): Promise<BookOffer[]> {
    return this.prisma.$queryRaw<BookOffer[]>(bookOffers(bookId));
  }

  /**
   * Each offer's photos in order (story 04-03), in one read, each one a reader may see
   * (`allowedPhotoUrl`). A copy listed before photos had places (the seed) shows its one photo.
   */
  private async photos(offers: BookOffer[]): Promise<Map<string, string[]>> {
    const rows = offers.length ? await this.prisma.$queryRaw<OfferPhoto[]>(offerPhotos(offers.map((o) => o.listingId))) : [];
    const byOffer = new Map<string, string[]>();
    for (const row of rows) byOffer.set(row.listingId, [...(byOffer.get(row.listingId) ?? []), row.url]);
    return new Map(
      offers.map((o) => {
        const urls = byOffer.get(o.listingId) ?? (o.photoUrl ? [o.photoUrl] : []);
        return [o.listingId, urls.map((url) => allowedPhotoUrl(url)).filter((url): url is string => url !== null)];
      }),
    );
  }

  /**
   * « Du même rayon » for the book `slug`: the rayon's rail without this book, at most 8. The
   * rail is the same for every book of the rayon, so it is read once per 60 s per rayon (a burst
   * of book pages costs the database one read), under the home's time limit. The rail is extra:
   * a read that fails or stops at that limit leaves it out (logged), the page itself still
   * answers, and the rayon is not asked again for 10 s.
   */
  private async sameRayon(slug: string, rayon: Rayon): Promise<SearchItemDto[]> {
    const now = Date.now();
    let memo = this.rails.get(rayon);
    if (!memo || now >= memo.until) {
      const fresh: { until: number; value: Promise<SearchItemDto[]> } = { until: now + this.railMaxAgeMs, value: Promise.resolve([]) };
      fresh.value = this.readRail(rayon).catch((error: unknown) => {
        this.logger.warn(`Rail « ${rayon} » left out: ${stoppedByTimeout(error) ? 'stopped at its time limit' : String(error)}`);
        fresh.until = Date.now() + RAIL_RETRY_MS;
        return [];
      });
      memo = fresh;
      this.rails.set(rayon, fresh);
    }
    return (await memo.value).filter((item) => item.book.slug !== slug).slice(0, SAME_RAYON_MAX);
  }

  /**
   * Books of `rayon` in stock, one copy each (its cheapest, then the oldest), each naming its
   * shop; the newest of those copies first. One more than the rail shows, so leaving
   * out the page's own book still fills it.
   */
  private async readRail(rayon: Rayon): Promise<SearchItemDto[]> {
    // The limit and the read in one transaction (`SET LOCAL` lasts until its end), sent as a batch.
    const [, rows] = await this.prisma.$transaction([
      this.prisma.$executeRaw`SELECT set_config('statement_timeout', ${String(this.statementTimeoutMs)}, true)`,
      this.railQuery(rayon),
    ]);
    return rows.map(toItem);
  }

  private railQuery(rayon: Rayon) {
    return this.prisma.$queryRaw<CopyRow[]>(Prisma.sql`
      SELECT * FROM (
        SELECT DISTINCT ON (copies."bookId") copies.*
        FROM (${COPIES_WITH_BOOKS}) copies
        JOIN "Book" rb ON rb."id" = copies."bookId"
        WHERE rb."rayon" = ${rayon}::"Rayon"
        ORDER BY copies."bookId", copies."priceXaf", copies."createdAt", copies."listingId"
      ) cheapest
      ORDER BY "createdAt" DESC, "listingId" DESC
      LIMIT ${SAME_RAYON_MAX + 1}`);
  }
}
