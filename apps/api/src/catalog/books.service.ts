import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { BookCondition, City, Rayon } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { chosenCopy, whatThePageMayShow } from './book-page.js';
import { type BookPageDto, SAME_RAYON_MAX } from './book-page.dto.js';
import { COPIES_WITH_BOOKS, type CopyRow, HOME_MAX_AGE_S, HOME_STATEMENT_TIMEOUT_MS, toItem } from './home.service.js';
import { type BookCopy, bookCopies } from './in-stock-copies.js';
import type { SearchItemDto } from './search.dto.js';
import { allowedPhotoUrl, stoppedByTimeout } from './search.service.js';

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
   * The book page of `slug`, or null when the book is unknown: the copy `listingId` when it
   * is one of the book's, else the default one (`chosenCopy`), and only what rule P5 lets the
   * page say of other shops (`whatThePageMayShow`). The copies are read through the catalog's
   * seam (`bookCopies`), approved shops only (story 03-01): a book whose copies are all in
   * pending shops answers as one no shop ever listed. A book has a handful of copies (one per
   * shop and condition at most).
   */
  async findBookPage(slug: string, listingId: string | undefined): Promise<BookPageDto | null> {
    const book = await this.prisma.book.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        title: true,
        author: true,
        isbn: true,
        rayon: true,
        language: true,
        publisher: true,
        publishedYear: true,
        format: true,
        pages: true,
        summary: true,
      },
    });
    if (!book) return null;
    const { id: bookId, ...reference } = book;
    const [copies, sameRayon] = await Promise.all([this.copies(bookId), this.sameRayon(book.slug, book.rayon)]);
    const copy = chosenCopy(copies, listingId);
    if (!copy) return { ...reference, listing: null, lastCopy: false, sameRayon };
    const { otherCopies, sameShopCopy, ...rule } = whatThePageMayShow(copy, copies);
    return {
      ...reference,
      listing: {
        id: copy.id,
        store: copy.store,
        priceXaf: copy.priceXaf,
        condition: copy.condition,
        quantity: copy.quantity,
        photoUrl: allowedPhotoUrl(copy.photoUrl),
      },
      ...rule,
      ...(otherCopies
        ? { otherCopies: otherCopies.map((c) => ({ listingId: c.id, store: c.store, condition: c.condition, priceXaf: c.priceXaf })) }
        : {}),
      ...(sameShopCopy
        ? { sameShopCopy: { listingId: sameShopCopy.id, condition: sameShopCopy.condition, priceXaf: sameShopCopy.priceXaf } }
        : {}),
      sameRayon,
    };
  }

  /** Every copy of the book, in stock or not, as the P5 rule and the page read it. */
  private async copies(bookId: string) {
    const rows = await this.prisma.$queryRaw<BookCopy[]>(bookCopies(bookId));
    return rows.map((row) => ({
      id: row.listingId,
      storeId: row.storeId,
      priceXaf: row.priceXaf,
      quantity: row.quantity,
      condition: row.condition as BookCondition,
      photoUrl: row.photoUrl,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      store: { slug: row.storeSlug, name: row.storeName, district: row.district, city: row.city as City },
    }));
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
   * shop (rule P5); the newest of those copies first. One more than the rail shows, so leaving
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
