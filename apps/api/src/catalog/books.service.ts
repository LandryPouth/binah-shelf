import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { BookCondition, City, Rayon } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { chosenCopy, whatThePageMayShow } from './book-page.js';
import { type BookPageDto, SAME_RAYON_MAX } from './book-page.dto.js';
import { COPIES_WITH_BOOKS, type CopyRow, toItem } from './home.service.js';
import { type BookCopy, bookCopies } from './in-stock-copies.js';
import type { SearchItemDto } from './search.dto.js';
import { allowedPhotoUrl } from './search.service.js';

@Injectable()
export class BooksService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The book page of `slug`, or null when the book is unknown: the copy `listingId` when it
   * is one of the book's, else the default one (`chosenCopy`), and only what rule P5 lets the
   * page say of other shops (`whatThePageMayShow`). The copies are read through the catalog's
   * seam (`bookCopies`); a book has a handful of them (one per shop and condition at most).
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
    const [copies, sameRayon] = await Promise.all([this.copies(bookId), this.sameRayon(bookId, book.rayon)]);
    const copy = chosenCopy(copies, listingId);
    if (!copy) return { ...reference, listing: null, lastCopy: false, sameRayon };
    const { otherCopies, ...rule } = whatThePageMayShow(copy, copies);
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
   * « Du même rayon »: other books of `rayon` in stock, one copy each (its cheapest, then the
   * oldest), each naming its shop (rule P5); the newest of those copies first, at most 8.
   */
  private async sameRayon(bookId: string, rayon: Rayon): Promise<SearchItemDto[]> {
    const rows = await this.prisma.$queryRaw<CopyRow[]>(Prisma.sql`
      SELECT * FROM (
        SELECT DISTINCT ON (copies."bookId") copies.*
        FROM (${COPIES_WITH_BOOKS}) copies
        JOIN "Book" rb ON rb."id" = copies."bookId"
        WHERE rb."rayon" = ${rayon}::"Rayon" AND copies."bookId" <> ${bookId}::uuid
        ORDER BY copies."bookId", copies."priceXaf", copies."createdAt", copies."listingId"
      ) cheapest
      ORDER BY "createdAt" DESC, "listingId" DESC
      LIMIT ${SAME_RAYON_MAX}`);
    return rows.map(toItem);
  }
}
