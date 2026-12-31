import type { Prisma } from '../generated/prisma/client.js';
import type { BookCondition, City } from '../generated/prisma/enums.js';
import { type BookOffer, bookOffers } from './in-stock-copies.js';

/** One public offer in stock of a book, as another module reads it (story 11-04). */
export type InStockOffer = {
  storeId: string;
  storeName: string;
  city: City;
  condition: BookCondition;
  priceXaf: number;
  /** The printing's title and language (story 15-12): the copy may be the book's other title. */
  title: string;
  language: string | null;
  bookId: string;
};

/**
 * The public offers in stock of the book `bookId` (every printing of its work, story 15-11, and every edition), cheapest first: the book page's
 * own rule (`bookOffers`: published, available stock above zero, approved shop), for the requests'
 * « found » sweep (story 11-04), which never reads `Listing` itself.
 */
export async function inStockOffersOf(db: Pick<Prisma.TransactionClient, '$queryRaw'>, bookId: string): Promise<InStockOffer[]> {
  const rows = await db.$queryRaw<BookOffer[]>(bookOffers(bookId));
  return rows.map((row) => ({
    storeId: row.storeId,
    storeName: row.storeName,
    city: row.city as City,
    condition: row.condition as BookCondition,
    priceXaf: row.priceXaf,
    title: row.title,
    language: row.language,
    bookId: row.bookId,
  }));
}

/** The id of the book at `/books/{slug}`, or null: a request links only to a real book (story 11-04). */
export async function bookIdOfSlug(db: Pick<Prisma.TransactionClient, 'book'>, slug: string): Promise<string | null> {
  return (await db.book.findUnique({ where: { slug }, select: { id: true } }))?.id ?? null;
}
