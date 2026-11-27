import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { BookPageDto } from './book-page.dto.js';

@Injectable()
export class BooksService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The book page of `slug`, or null when the book is unknown. Its listing is the oldest
   * one with stock, else the oldest one (sold out everywhere). Which shop a book page
   * shows (business rule P5: other shops only for the last copy or none left) is
   * decided in epic 06; until then a book has a handful of listings, read in full.
   */
  async findBookPage(slug: string): Promise<BookPageDto | null> {
    const book = await this.prisma.book.findUnique({
      where: { slug },
      select: {
        slug: true,
        title: true,
        author: true,
        isbn: true,
        listings: {
          // id breaks ties, so two listings created together always come back in the same order
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: {
            priceXaf: true,
            condition: true,
            quantity: true,
            store: { select: { slug: true, name: true, district: true } },
          },
        },
      },
    });
    if (!book) return null;
    const { listings, ...rest } = book;
    const listing = listings.find((l) => l.quantity > 0) ?? listings[0] ?? null;
    return { ...rest, listing };
  }
}
