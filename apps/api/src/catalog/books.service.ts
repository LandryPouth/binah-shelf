import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { BookPageDto } from './book-page.dto.js';

@Injectable()
export class BooksService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The book page of `slug`, with its oldest listing, or null when the book is unknown.
   * Which shop a book page shows (business rule P5) is decided in epic 06.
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
          orderBy: { createdAt: 'asc' },
          take: 1,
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
    const [listing] = listings;
    return { ...rest, listing: listing ?? null };
  }
}
